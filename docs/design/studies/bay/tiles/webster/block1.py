"""Webster Street, block 1 north of Central Avenue. Names give the side and distance in metres."""
from math import cos, pi, sin, sqrt


def west_24(front, W, D, H):
    wall = 'B69A85'
    cap = '846C5D'
    trim = '493B31'
    glass = '213743'
    stone = ['92796A', 'C8B19C', '75665C', 'D4C1A9', '887366', 'AF9683']
    front.box(0, W, 0, H, -D, -0.44, wall)
    front.box(0, W, 3.02, H, -0.44, 0, wall)
    front.box(0, W, H - 0.075, H, -0.48, 0.075, cap)
    front.box(0, W, 3.06, 3.21, -0.45, 0.24, 'A38770')
    front.box(0, W, 2.98, 3.08, -0.46, 0.36, '59463A')
    front.box(0, W, 2.93, 2.98, -0.45, 0.32, 'CDA778')

    def masonry(a, b, h):
        front.box(a, b, 0, h, -0.44, 0.025, '78695E')
        for j in range(int(h / 0.27)):
            x = a
            i = 0
            for _ in range(256):
                if x >= b - 0.025:
                    break
                t = min(b, x + 0.21 + (i * 13 + j * 7 + int(a * 9)) % 5 * 0.065)
                y = j * 0.27
                if t - x > 0.05:
                    c = stone[(i * 5 + j * 3 + int(a * 7)) % 6]
                    front.panel(x + .012, t - .012, y + .012, y + .258, .15, c)
                x = t
                i = i + 1

    def pier(a, b):
        masonry(a, b, 3.03)
        front.box(a - 0.035, b + 0.035, 2.91, 3.025, 0.02, 0.13, 'B69A7C')

    def display(a, b, n):
        masonry(a, b, 0.81)
        front.box(a, b, 0.79, 0.88, -0.43, 0.12, 'E1BF94')
        front.box(a, b, 0.88, 3.02, -0.44, -0.17, trim)
        front.window(a + 0.055, b - 0.055, 0.93, 2.58, -0.16, trim, glass, n, 1)
        front.window(a + 0.055, b - 0.055, 2.61, 2.97, -0.155, trim, '344C53', n, 1)
        front.box(a, b, 2.55, 2.63, -0.17, 0.012, '937254')
        for i in range(n):
            x = a + (b - a) * (i + 0.5) / n
            front.panel(x - 0.19, x + 0.19, 2.82, 2.845, -0.055, 'EDC586')

    def entry(a, b):
        front.box(a, b, 0, 3.02, -0.44, -0.405, '372F2B')
        front.box(a, b, 0, 0.085, -0.405, 0.115, 'C2AE97')
        m = (a + b) / 2
        for l, r in [(a + 0.045, m - 0.022), (m + 0.022, b - 0.045)]:
            front.box(l, r, 0.085, 2.46, -0.404, -0.34, trim)
            front.window(l + 0.055, r - 0.055, 0.29, 2.34, -0.331, '765B44', '192F39', 1, 1)
            front.box(l + 0.04, r - 0.04, 0.13, 0.26, -0.33, -0.22, 'AD8B62')
        for x in [m - 0.135, m + 0.135]:
            front.box(x - 0.018, x + 0.018, 0.91, 1.33, -0.23, -0.16, 'D9B77F')
        front.window(a + 0.04, b - 0.04, 2.48, 2.97, -0.39, trim, glass, 2, 1)
        for x in [a, b - 0.07]:
            front.box(x, x + 0.07, 0.08, 3, -0.4, 0.02, '49382D')
    pier(0, 0.52)
    display(0.52, 3.65, 3)
    pier(3.65, 4.12)
    entry(4.12, 5.94)
    pier(5.94, 6.39)
    display(6.39, 10.01, 3)
    pier(10.01, 10.58)
    display(10.58, 14.94, 3)
    pier(14.94, 15.56)
    display(15.56, 19.54, 3)
    pier(19.54, 20.04)
    entry(20.04, 21.91)
    pier(21.91, 22.32)
    display(22.32, W - 0.39, 2)
    pier(W - 0.39, W)
    for x in [1.1, 6.8, 11.1, 16.1, 22.5]:
        front.box(x, x + 0.66, 2.93, 2.99, 0.13, 0.28, 'FFDB98')
    for x, y, w, h, c in [(2.52, 2.29, 0.77, 0.24, 'C94332'), (2.67, 1.97, 0.5, 0.16, '53A678'), (12.28, 2.24, 1.26, 0.17, 'CA914F')]:
        front.panel(x, x + w, y, y + h, -0.045, c)
    for x, w, h, c in [(15.34, 1.24, 0.91, 'E9E2C9'), (22.86, 1.58, 1.02, 'EDD16A')]:
        front.box(x - 0.045, x + 0.045, 3.39, 4.14, 0, w + 0.15, trim)
        front.box(x - 0.085, x + 0.085, 3.32, 3.32 + h, 0.25, w + 0.23, '506649')
        for u in [x - 0.092, x + 0.092]:
            front.poly([(u, 3.39, 0.32), (u, 3.39, w + 0.16), (u, 3.25 + h, w + 0.16), (u, 3.25 + h, 0.32)], c)
        front.box(x - 0.09, x + 0.09, 3.36, 3.29 + h, w + 0.23, w + 0.25, c)
        front.box(x - 0.32, x + 0.32, 3.35, 3.31 + h, w + 0.25, w + 0.32, '516047')
        front.panel(x - 0.27, x + 0.27, 3.4, 3.26 + h, w + 0.325, c)


def west_41(front, W, D, H):
    sage = '839C83'
    light = 'A2B598'
    dark = '2E483D'
    trim = '263A34'
    glass = '223E4B'
    brick = 'A65D49'
    front.box(0, W, 0, H, -D, -0.52, sage)
    front.box(0, W, 2.79, H, -0.52, 0, sage)
    front.box(0, W, 3.28, 3.37, -0.53, 0.115, '526B59')
    front.box(0, W, 3.37, 3.46, -0.55, 0.2, dark)
    front.box(0, W, 3.46, H, -0.55, 0.235, 'ABC0A3')
    for i in range(13):
        x = 0.15 + i * 0.7
        front.box(x, x + 0.15, 3.12, 3.31, 0, 0.16, '425D4D')
        front.box(x - 0.025, x + 0.175, 3.26, 3.31, 0.15, 0.2, dark)

    def base(a, b, h):
        front.box(a, b, 0, h, -0.52, 0.035, '8F5144')
        for j in range(int(h / 0.115)):
            y = j * 0.115
            front.panel(a, b, y + 0.005, y + 0.014, 0.04, 'CC8B70')
            x = a + 0.14 + j % 2 * 0.15
            for _ in range(256):
                if x >= b - 0.015:
                    break
                front.panel(x, x + 0.012, y + 0.014, y + 0.115, 0.041, 'C1816B')
                x = x + 0.31
        front.box(a, b, h - 0.035, h + 0.035, -0.04, 0.095, 'D59474')

    def column(a, b):
        base(a, b, 0.87)
        front.box(a, b, 0.87, 2.79, -0.52, 0, sage)
        front.box(a, b, 0.89, 0.96, 0.002, 0.045, light)

    def shop(a, b):
        base(a, b, 0.45)
        front.box(a, b, 0.45, 2.79, -0.52, -0.15, dark)
        front.window(a + 0.045, b - 0.045, 0.54, 2.15, -0.14, trim, glass, 2, 1)
        front.window(a + 0.045, b - 0.045, 2.18, 2.67, -0.14, trim, '304D54', 2, 1)
        front.box((a + b) / 2 - 0.035, (a + b) / 2 + 0.035, 0.55, 2.16, -0.05, 0.012, '43564A')
        front.box(a - 0.035, b + 0.035, 0.45, 0.535, -0.15, 0.09, 'D6AB83')
        front.box(a, b, 2.12, 2.21, -0.15, 0.055, dark)
        for x in [a, b - 0.065]:
            front.box(x, x + 0.065, 0.54, 2.77, -0.14, 0.045, '476052')
        l = a - 0.125
        r = b + 0.125
        front.poly([(l, 2.91, 0.025), (r, 2.91, 0.025), (r, 2.49, 0.61), (l, 2.49, 0.61)], '334F46')
        for x in [l, r]:
            front.poly([(x, 2.91, 0.025), (x, 2.49, 0.61), (x, 2.49, 0.025)], '243D35')
        front.box(l, r, 2.36, 2.49, 0.55, 0.615, '263F37')
        front.box(l - 0.018, r + 0.018, 2.47, 2.515, 0.6, 0.65, '78947B')
        front.box(l, r, 2.89, 2.95, 0, 0.095, '55735D')
        for x in [a + 0.14, b - 0.14]:
            front.beam((x, 2.18, 0.025), (x, 2.45, 0.55), 0.035, dark)
    column(0, 0.43)
    shop(0.43, 2.7)
    column(2.7, 3.38)
    column(5.69, 6.23)
    shop(6.23, 8.48)
    column(8.48, W)
    a = 3.38
    b = 5.69
    m = (a + b) / 2
    front.box(a, b, 0, 2.79, -0.52, -0.475, '23362E')
    front.box(a, b, 0, 0.085, -0.475, 0.12, 'DBC2A1')
    front.box(a, b, 0.085, 0.135, -0.47, -0.12, 'AE9275')
    for l, r in [(a + 0.06, m - 0.07), (m + 0.07, b - 0.06)]:
        front.box(l, r, 0.135, 2.29, -0.475, -0.39, trim)
        front.window(l + 0.055, r - 0.055, 0.32, 2.19, -0.38, dark, '192F39', 1, 1)
        front.box(l + 0.065, r - 0.065, 0.87, 0.935, -0.285, -0.245, '485C4B')
        front.box(l + 0.045, r - 0.045, 0.16, 0.29, -0.38, -0.275, '506156')
        x = r - 0.15
        front.box(x - 0.021, x + 0.021, 1.01, 1.34, -0.27, -0.205, 'DBBA84')
    front.window(a + 0.035, b - 0.035, 2.31, 2.72, -0.46, trim, glass, 3, 1)
    front.box(m - 0.13, m + 0.13, 0.135, 2.74, -0.46, -0.2, '526B54')
    front.box(m - 0.135, m + 0.135, 0.135, 0.84, -0.2, -0.14, '995D4B')
    for x in [a, b - 0.065]:
        front.box(x, x + 0.065, 0.1, 2.53, -0.465, 0.015, '506B56')
    for i in range(12):
        x = a + i * (b - a) / 12
        t = a + (i + 1) * (b - a) / 12
        y = 2.34 + 0.275 * sin(pi * i / 12)
        v = 2.34 + 0.275 * sin(pi * (i + 1) / 12)
        front.extrude([(x, y), (t, v), (t, 2.795), (x, 2.795)], -0.47, 0.008, sage)
        front.beam((x, y, 0.022), (t, v, 0.022), 0.043, light)
    front.panel(3.49, 5.57, 2.83, 3.13, 0.012, '879F85')


def west_57(front, W, D, H):
    wall = 'B4ADA5'
    edge = '958D85'
    trim = '484640'
    glass = '263E49'
    cream = 'D5CBB4'
    front.box(0, W, 0, H, -D, -0.62, wall)
    front.box(0, W, 3.27, H, -0.62, 0, wall)
    front.box(0, W, H - 0.09, H, -0.65, 0.045, '958B83')
    front.box(0, 0.37, 0, 3.27, -0.62, 0, wall)
    front.box(1.85, 2.24, 0, 3.27, -0.62, 0, wall)
    front.box(W - 0.49, W, 0, 3.27, -0.62, 0, wall)
    front.box(0.37, 1.85, 2.16, 3.27, -0.62, 0, wall)
    front.box(0.37, 1.85, 0, 2.16, -0.62, -0.19, '746E67')
    front.box(0.445, 1.775, 0.04, 2.07, -0.19, -0.12, 'A9A69D')
    front.panel(0.51, 1.71, 0.12, 1.98, -0.11, 'B8B4AA')
    front.box(0.37, 1.85, 2.09, 2.17, -0.19, 0.035, '8F857A')
    front.box(0.39, 1.82, 0, 0.055, -0.18, 0.075, 'D1BDA4')
    front.box(1.55, 1.6, 0.9, 1.05, -0.105, -0.04, '716B60')
    for x in [0.12, 1.99, W - 0.26]:
        front.box(x - 0.046, x + 0.046, 0.13, 0.26, 0, 0.025, '766D62')
    a = 2.24
    b = 8.65
    front.box(a, b, 0, 1.03, -0.62, -0.055, 'AAA197')
    front.box(a, b, 0.96, 1.075, -0.12, 0.065, 'C8B79D')
    front.box(a, b, 1.075, 3.27, -0.62, -0.2, trim)
    for i in range(5):
        l = a + i * (b - a) / 5
        r = a + (i + 1) * (b - a) / 5
        front.window(l + 0.025, r - 0.025, 1.1, 2.49, -0.185, 'A49780', glass, 1, 1)
        front.window(l + 0.025, r - 0.025, 2.52, 2.99, -0.18, '95866F', '344B53', 2, 1)
        front.box(l, l + 0.045, 1.075, 3.07, -0.2, -0.04, 'E1D1B1')
    front.box(a, b, 2.46, 2.54, -0.18, -0.025, 'CFB995')
    front.box(a, b, 2.99, 3.12, -0.2, -0.01, '514A3C')
    for x, w, h, c in [(2.56, 0.44, 0.38, 'D7C8A2'), (3.83, 1.14, 0.66, 'BDB9A9'), (5.03, 0.73, 0.46, '984438'), (5.93, 0.92, 0.63, 'BEB9AA'), (7.71, 0.51, 0.68, '777D72')]:
        front.panel(x, x + w, 1.14, 1.14 + h, -0.078, c)
    front.panel(4.02, 5.82, 1.33, 1.51, -0.068, 'A6463A')
    front.panel(4.22, 5.57, 1.53, 1.65, -0.067, 'D1C7AF')
    front.box(8.65, 8.83, 0, 3.27, -0.62, 0.005, '8A8072')
    front.box(8.83, W - 0.49, 0, 3.27, -0.62, -0.55, '403D35')
    front.box(8.83, W - 0.49, 0, 0.085, -0.55, 0.115, 'D4C0A2')
    for l, r in [(8.88, 9.88), (9.92, 10.84)]:
        front.box(l, r, 0.085, 2.54, -0.55, -0.445, '8A7761')
        front.window(l + 0.045, r - 0.045, 0.27, 2.44, -0.435, 'C5B292', '203944', 1, 2)
        front.box(l + 0.035, r - 0.035, 0.12, 0.23, -0.435, -0.315, 'AF9878')
        x = l + 0.13
        front.box(x, x + 0.035, 0.91, 1.34, -0.335, -0.245, 'E3BD7D')
    front.window(8.88, 10.84, 2.56, 3.13, -0.535, trim, glass, 3, 1)
    for x in [2.2, 10.84]:
        front.box(x, x + 0.095, 0, 3.15, -0.05, 0.09, '504C42')
    l = 1.84
    r = 11.24
    for i in range(15):
        x = l + i * (r - l) / 15
        t = l + (i + 1) * (r - l) / 15
        c = ['C8BEA8', 'CAC0AA', 'C6BCA6'][i % 3]
        front.poly([(x, 4.26, 0.035), (t, 4.26, 0.035), (t, 3.19, 1.03), (x, 3.19, 1.03)], c)
    for x in [l, r]:
        front.poly([(x, 4.26, 0.035), (x, 3.19, 1.03), (x, 3.19, 0.035)], 'A69982')
    front.box(l, r, 3.09, 3.2, 0.02, 1.035, '867B66')
    front.box(l, r, 2.84, 3.16, 0.94, 1.065, '292F2C')
    front.box(l, r, 3.16, 3.2, 1.025, 1.08, cream)
    front.box(2.12, 2.25, 0, 2.85, 0.84, 0.99, '393B35')
    front.box(10.72, 10.85, 0, 2.85, 0.84, 0.99, '393B35')
    front.box(l, r, 4.23, 4.29, 0, 0.09, 'DCCFB4')
    front.box(9.18, 9.98, 4.65, 5.46, 0, 0.095, '44433C')
    front.box(9.24, 9.92, 4.71, 5.4, 0.095, 0.125, 'BBA16B')
    front.panel(9.29, 9.87, 4.76, 5.35, 0.13, '514F43')
    front.poly([(9.58, 5.29, 0.14), (9.81, 5.06, 0.14), (9.58, 4.82, 0.14), (9.35, 5.06, 0.14)], 'D9B871')


def west_68(front, W, D, H):
    cream = 'D6D5CE'
    metal = 'ADB7B4'
    red = '873E34'
    glass = '294957'
    dark = '223743'
    gold = 'D5AA68'
    front.box(0, W, 0, H - 0.22, -D, -0.38, 'C7BDAA')
    front.box(0, W, H - 0.22, H - 0.13, -D, -0.32, 'ACAAA0')
    front.box(0, W, 3.01, H - 0.07, -0.38, 0, cream)
    front.box(0, W, 3.12, 3.2, -0.37, 0.075, 'A19D90')
    front.box(0, W, H - 0.09, H, -0.4, 0.07, 'E8E6DC')
    for a, b in [(0, 0.32), (W - 0.36, W)]:
        front.box(a, b, 0, H, -0.42, 0.15, red)
        front.box(a, b, 0.08, 0.24, 0.15, 0.19, '71352F')
        front.box(a, b, H - 0.09, H, 0.15, 0.21, 'AF6450')
        for i in range(1, 18):
            y = i * 0.25
            front.box(a + 0.012, b - 0.012, y, y + 0.012, 0.151, 0.158, '974C40')
    for x in [1.53, 2.75, 3.97, 5.19, 6.41, 7.63, 8.85, 10.07]:
        front.box(x, x + 0.014, 3.21, H - 0.11, 0, 0.012, 'BDBEB8')
    front.box(0.32, W - 0.36, 0, 0.15, -0.37, 0.04, '978B76')

    def shop(a, b, n):
        front.box(a, b, 0.15, 0.41, -0.36, 0.015, 'B7AD98')
        front.box(a, b, 0.4, 0.47, -0.35, 0.115, gold)
        front.window(a, b, 0.47, 2.22, -0.105, metal, glass, n, 1)
        front.window(a, b, 2.24, 3.16, -0.104, metal, '385866', n, 1)
        front.box(a, b, 2.19, 2.27, -0.12, 0.046, 'D2CBB9')
        for i in range(n + 1):
            x = a + (b - a) * i / n
            front.box(x - 0.025, x + 0.025, 0.43, 3.17, -0.095, 0.063, 'D7D6C8')
        for i in range(n):
            x = a + (b - a) * i / n + 0.09
            w = (b - a) / n - 0.18
            front.poly([(x, 1.95, -0.008), (x + w * 0.55, 2.12, -0.008), (x + w * 0.85, 2.12, -0.008), (x, 1.82, -0.008)], '456573')

    def entry(a, b):
        front.box(a, b, 0.01, 0.09, -0.38, 0.08, 'B7A68B')
        front.box(a, a + 0.075, 0.09, 3.17, -0.38, 0.035, metal)
        front.box(b - 0.075, b, 0.09, 3.17, -0.38, 0.035, metal)
        front.window(a + 0.075, b - 0.075, 0.11, 2.27, -0.345, 'AEB6AC', dark, 1, 1)
        front.window(a + 0.075, b - 0.075, 2.29, 3.16, -0.22, metal, glass, 1, 1)
        front.box(a + 0.09, b - 0.09, 0.12, 0.32, -0.25, -0.22, '89928C')
        front.box(b - 0.22, b - 0.18, 0.93, 1.36, -0.235, -0.155, gold)
        front.box(a, b, 2.23, 2.31, -0.36, 0.04, 'D2CBB9')
    shop(0.32, 1.48, 1)
    entry(1.48, 2.62)
    shop(2.62, 5.43, 2)
    front.box(5.43, 5.57, 0.13, 3.19, -0.38, 0.085, 'D8D0BC')
    entry(5.57, 6.71)
    shop(6.71, W - 0.36, 3)
    for x in [6.99, 8.37, 9.69]:
        front.box(x, x + 0.055, 2.81, 3.11, -0.07, -0.025, 'E3B96D')
        front.box(x - 0.12, x + 0.17, 2.78, 2.84, -0.09, -0.014, 'FFE3A0')
    front.box(6.12, 8.72, 3.87, 3.95, 0.02, 0.19, '73594B')
    for x in [6.43, 8.4]:
        front.box(x, x + 0.055, 3.88, 4.55, 0.01, 0.2, '80644C')

    def plaque(cx, cy, rx, ry, z, c):
        p = []
        for i in range(16):
            t = 2 * pi * i / 16
            p.append((cx + rx * cos(t), cy + ry * sin(t)))
        front.extrude(p, z, z + 0.045, c)
    plaque(7.42, 4.48, 1.3, 0.59, 0.2, '63483F')
    plaque(7.42, 4.48, 1.245, 0.54, 0.247, 'EAE3D6')
    plaque(7.42, 4.48, 1.18, 0.475, 0.294, 'DED8CC')


def east_78(front, W, D, H):
    brick = '856953'
    shadow = '392F29'
    glass = '192D35'
    sand = 'C4B79E'
    e = H - 0.49
    front.box(0, W, 0, e, -D, -0.48, brick)
    front.box(0, W, 0, 0.71, -0.48, 0.015, 'A58367')
    front.box(0, W, 3.43, e, -0.48, 0.035, brick)
    openings = [(3.04, 5.43), (7.67, 8.59), (10.83, 11.76), (13.96, 14.88), (17.11, 18.04), (20.27, 21.65)]
    last = 0
    for a, b in openings:
        front.box(last, a, 0.71, 3.43, -0.48, 0.015, brick)
        for i in range(19):
            y = 0.76 + i * 0.14
            front.panel(last + 0.012, a - 0.012, y, y + 0.012, 0.021, 'AE8A6C')
            for j in range(int((a - last) / 0.54)):
                x = last + 0.16 + j * 0.54 + i % 2 * 0.27
                if x < a - 0.03:
                    front.panel(x, x + 0.014, y + 0.012, y + 0.14, 0.022, 'AC8569')
        front.box(a, b, 0.71, 3.43, -0.48, -0.405, shadow)
        front.box(a, a + 0.105, 0.71, 3.43, -0.405, 0.026, '74553F')
        front.box(b - 0.105, b, 0.71, 3.43, -0.405, 0.026, '806047')
        front.box(a + 0.105, b - 0.105, 3.23, 3.43, -0.405, 0.01, '503E33')
        if a == 3.04:
            front.box(a + 0.11, b - 0.11, 0.71, 3.23, -0.405, -0.28, '594B3B')
            for i in range(18):
                y = 0.75 + i * 0.137
                front.panel(a + 0.13, b - 0.13, y, y + 0.014, -0.271, '76634D')
                for j in range(4):
                    x = a + 0.17 + j * 0.49 + i % 2 * 0.22
                    front.panel(x, x + 0.014, y + 0.014, y + 0.137, -0.27, '705B47')
        else:
            front.window(a + 0.12, b - 0.12, 0.84, 3.19, -0.39, '332D27', glass, 1, 1)
            front.panel(a + 0.17, b - 0.17, 2.72, 3.12, -0.29, '152329')
            front.box(a + 0.095, b - 0.095, 0.72, 0.85, -0.36, 0.055, 'B39372')
            front.box(a + 0.105, b - 0.105, 3.08, 3.21, -0.36, -0.025, '342F2C')
        last = b
    front.box(last, W, 0.71, 3.43, -0.48, 0.015, brick)
    for i in range(19):
        y = 0.76 + i * 0.14
        front.panel(last + 0.01, W - 0.01, y, y + 0.012, 0.021, 'AE8A6C')
        for j in range(6):
            x = last + 0.16 + j * 0.54 + i % 2 * 0.27
            if x < W - 0.02:
                front.panel(x, x + 0.014, y + 0.012, y + 0.14, 0.022, 'AC8569')
    for i in range(5):
        y = 0.05 + i * 0.135
        front.panel(0, W, y, y + 0.012, 0.023, 'B49475')
        for j in range(45):
            x = 0.12 + j * 0.55 + i % 2 * 0.275
            front.panel(x, x + 0.014, y + 0.012, y + 0.135, 0.024, 'AB876A')
    front.box(0, W, 0, 0.13, 0.016, 0.065, '82674F')
    front.box(0, W, 3.29, 3.47, -0.01, 0.49, '40382E')
    front.box(0, W, 3.47, 3.57, -0.035, 0.58, '887A67')
    front.box(0, W, 3.57, 4.76, -0.06, 0.59, sand)
    front.box(0, W, 3.57, 3.65, 0.59, 0.625, 'B79C7E')
    front.box(0, W, 4.69, 4.78, 0.59, 0.65, 'E5CAA4')
    for i in range(1, 14):
        x = W * i / 14
        front.box(x - 0.013, x + 0.013, 3.66, 4.68, 0.59, 0.604, 'B99F82')
    front.box(0, W, 4.705, H - 0.08, -D, 0.15, '625D51')
    front.box(0, W, H - 0.08, H, -D, 0.21, '514D44')
    for i in range(63):
        x = i * W / 63
        front.panel(x + 0.012, x + W / 63 - 0.012, 4.8, H - 0.11, 0.159, '887D66' if i % 3 else '657261')
    front.box(0, W, 4.765, 4.82, 0.15, 0.27, '564E42')
    front.box(22.07, 23.79, 4.03, 4.69, 0.605, 0.69, '887B66')
    front.box(22.12, 23.74, 4.08, 4.64, 0.69, 0.725, 'E3DECA')
    front.box(22.16, 23.7, 4.48, 4.6, 0.725, 0.74, '48647B')
    front.box(22.16, 23.7, 4.12, 4.18, 0.725, 0.74, '728591')
    front.box(0.17, W - 0.17, H, H + 0.025, -D + 0.17, -0.22, 'C6C3B6')
    front.box(0, 0.17, H, H + 0.1, -D, 0.18, '817968')
    front.box(W - 0.17, W, H, H + 0.1, -D, 0.18, '817968')
    front.box(0.17, W - 0.17, H, H + 0.1, -D, -D + 0.17, '817968')
    for x, z, w, d in [(14.2, -13.3, 2.4, 2.6), (18.6, -15.5, 1.8, 2.1), (5.2, -8.6, 1.1, 1.35)]:
        front.box(x, x + w, H + 0.025, H + 0.25, z - d, z, 'AAA99E')
        front.box(x - 0.055, x + w + 0.055, H + 0.25, H + 0.32, z - d - 0.055, z + 0.055, 'D8D7C9')
        front.box(x + 0.18, x + w - 0.18, H + 0.32, H + 0.35, z - d + 0.18, z - 0.18, '868E8B')


def west_84(front, W, D, H):
    sage = '899F7F'
    light = 'E1DBC1'
    green = '56796C'
    black = '252E32'
    glass = '284554'
    gold = 'DB9B45'
    front.box(0, W, 0, H - 0.16, -D, -0.63, '9CA790')
    front.box(0, W, H - 0.16, H - 0.09, -D, -0.48, '747F79')
    front.box(0, W, 3.19, H - 0.1, -0.63, 0, sage)
    front.box(0, W, H - 0.89, H - 0.16, 0, 0.045, '496967')
    front.box(0, W, H - 0.23, H - 0.12, 0.045, 0.12, '354D50')
    front.box(0, W, H - 0.12, H, -0.64, 0.18, 'BDBDAF')
    front.box(0, W, H - 0.94, H - 0.88, 0, 0.095, '778F7D')
    for x in [0, W - 0.14]:
        front.box(x, x + 0.14, 3.2, H - 0.88, 0, 0.04, 'A5B795')

    def upper(a, b, y, t, n):
        front.box(a - 0.09, b + 0.09, y - 0.09, t + 0.09, 0, 0.035, '78917B')
        front.window(a, b, y, t, 0.037, light, '203A48', n, 2)
        front.box(a - 0.12, b + 0.12, y - 0.105, y - 0.015, 0.035, 0.18, 'D9CBA4')
        front.box(a - 0.055, b + 0.055, t, t + 0.065, 0.035, 0.13, 'C8CEAF')
        for i in range(n):
            x = a + (b - a) * i / n
            front.panel(x + 0.072, x + (b - a) / n - 0.072, y + 0.09, y + 0.175, 0.131, '3B5862')
    upper(0.83, 1.44, 4.42, 5.42, 1)
    upper(1.49, 2.35, 4.42, 5.77, 1)
    upper(2.4, 2.97, 4.42, 5.42, 1)
    upper(5.13, 6.05, 4.52, 5.84, 1)
    front.box(0, W, 0, 0.16, -0.63, 0.055, '333F40')
    for a, b in [(0, 0.78), (W - 0.69, W)]:
        front.box(a, b, 0.16, 3.32, -0.63, 0.055, black)
        front.box(a + 0.08, b - 0.08, 0.32, 2.52, 0.055, 0.087, '303B3D')
    front.box(0.78, W - 0.69, 2.59, 3.28, -0.63, 0.035, '252D30')

    def display(a, b):
        front.box(a, b, 0.16, 0.49, -0.63, 0.045, '344043')
        front.box(a, b, 0.49, 0.56, -0.63, 0.135, 'C99A65')
        front.window(a, b, 0.56, 2.61, -0.113, '5A5245', glass, 1, 1)
        front.panel(a + 0.075, b - 0.075, 2.23, 2.52, -0.019, '816345')
        for i in range(3):
            x = a + 0.19 + (b - a - 0.38) * i / 2
            front.box(x - 0.042, x + 0.042, 2.32, 2.4, -0.017, 0.005, 'FFD991')
        front.poly([(a + 0.09, 0.68, -0.015), (b - 0.08, 0.68, -0.015), (b - 0.08, 1.01, -0.015), (a + 0.09, 0.79, -0.015)], '385566')
        front.panel(a + 0.1, b - 0.1, 1.94, 2.22, -0.013, '624C35')
        for x in [a + 0.15, b - 0.19]:
            front.box(x, x + 0.04, 0.58, 2.26, -0.01, 0.026, 'A88051')
    display(0.78, 2.56)
    display(4.83, W - 0.69)
    for a, b in [(2.56, 2.83), (4.56, 4.83)]:
        front.box(a, b, 0.17, 2.64, -0.63, 0.1, 'E5D7B9')
        front.box(a - 0.04, b + 0.04, 0.16, 0.37, -0.58, 0.15, '665645')
        front.box(a - 0.035, b + 0.035, 2.45, 2.61, -0.57, 0.14, 'BCA883')
    front.box(2.83, 4.56, 0.025, 0.105, -0.63, 0.24, 'B9AB93')
    front.box(2.83, 4.56, 0.105, 0.165, -0.63, 0.04, 'D0B996')
    front.window(2.83, 4.56, 0.17, 2.3, -0.6, '705C44', '1D3541', 2, 1)
    front.window(2.83, 4.56, 2.31, 2.59, -0.59, '766146', '735B40', 2, 1)
    for x in [3.58, 3.78]:
        front.box(x, x + 0.04, 0.93, 1.35, -0.5, -0.41, 'E1AF60')
    a = 0.05
    b = W - 0.06
    front.poly([(a, 3.54, 0.04), (b, 3.54, 0.04), (b, 2.76, 0.81), (a, 2.76, 0.81)], '343E43')
    for x in [a, b]:
        front.poly([(x, 3.54, 0.04), (x, 2.64, 0.04), (x, 2.64, 0.81), (x, 2.76, 0.81)], '202B30')
    front.box(a, b, 2.61, 2.77, 0.74, 0.83, '273237')
    front.box(a, b, 3.51, 3.57, 0.015, 0.1, '465052')

    def moon(t, r, dx):
        x = 3.55 + dx + r * cos(t)
        y = 3.1 + r * sin(t)
        return (x, y, 0.81 - (y - 2.76) * 0.77 / 0.78 + 0.018)
    for i in range(12):
        t = -pi / 2 + i * pi / 12
        u = t + pi / 12
        p = moon(t, 0.32, 0)
        q = moon(u, 0.32, 0)
        s = moon(t, 0.32, -0.17 * cos(t))
        v = moon(u, 0.32, -0.17 * cos(u))
        front.poly([p, q, v, s], gold)


def west_92(front, W, D, H):
    sage = '8CA48C'
    trim = 'E2DECC'
    warm = 'D8BF90'
    shade = '59776E'
    glass = '294855'
    roof = '694A40'
    front.box(0, W, 0, 7.91, -D, -0.62, 'A6AD96')
    front.box(0, W, 7.91, 8.04, -D, -0.57, '776A5D')
    front.box(0, W, 3.17, 7.9, -0.62, 0, sage)
    for i in range(29):
        y = 3.32 + i * 0.153
        front.box(0, W, y, y + 0.019, 0, 0.025, '789787')
    for a, b in [(0, 0.24), (1.24, 1.46), (6.13, W)]:
        front.box(a, b, 0, 3.2, -0.62, 0.04, shade)
    front.box(1.46, 6.13, 0, 0.71, -0.62, 0.04, sage)
    front.box(1.46, 6.13, 0.69, 0.78, -0.6, 0.15, warm)
    front.window(1.46, 6.13, 0.78, 2.37, -0.115, 'AAB6AA', '405B66', 3, 1)
    front.window(1.46, 6.13, 2.4, 2.99, -0.11, shade, '203C47', 7, 1)
    front.box(0.24, 1.24, 0.01, 0.1, -0.62, 0.17, 'B4A286')
    front.window(0.26, 1.22, 0.1, 2.31, -0.56, shade, '1D3540', 1, 1)
    front.window(0.25, 1.24, 2.36, 3, -0.14, trim, glass, 2, 2)
    for x in [0.19, 1.23, 6.08]:
        front.box(x, x + 0.14, 0.08, 3.08, -0.58, 0.14, 'D1BFA1')
    front.box(0, W, 3.02, 3.17, -0.58, 0.26, shade)
    front.box(0, W, 3.17, 3.32, -0.6, 0.37, trim)
    front.box(0, W, 3.32, 3.42, 0, 0.21, warm)
    for x in [0.12, 0.92, 1.76, 2.6, 3.48, 4.94]:
        front.box(x, x + 0.135, 3.44, 7.74, 0.026, 0.16, trim)
    for a, b in [(1.06, 1.74), (1.91, 2.58)]:
        front.window(a, b, 4.15, 6.65, 0.035, trim, glass, 1, 2)
        front.box(a - 0.075, b + 0.075, 4.06, 4.16, 0.04, 0.21, warm)
    for a, b in [(0.26, 0.91), (1.06, 1.74), (1.91, 2.58), (2.75, 3.47), (3.63, 4.93)]:
        front.window(a, b, 6.85, 7.51, 0.035, trim, '304A51', 1, 1)
    for y in [3.53, 4, 6.7, 7.55]:
        front.box(0, 5.43, y, y + 0.105, 0.029, 0.21, trim)
    for a, b in [(1.06, 1.74), (1.91, 2.58)]:
        for y, t in [(3.64, 3.98), (3.98, 3.64)]:
            front.beam((a, y, 0.18), (b, t, 0.18), 0.052, trim)
    front.box(0, 5.52, 7.72, 7.88, -0.1, 0.31, trim)
    front.box(0, 5.52, 7.88, 7.99, -0.15, 0.4, warm)
    front.poly([(0, 7.99, 0.38), (5.75, 7.99, 0.38), (5.75, 8.96, -0.77), (0, 8.96, -0.77)], roof)
    for x in [0, 5.75]:
        front.poly([(x, 7.99, 0.38), (x, 8.96, -0.77), (x, 7.99, -0.77)], '744637')
    front.box(0, 5.75, 8.92, 8.99, -0.87, -0.72, '663E35')
    P = [(5, 0.04), (5.63, 0.93), (7.06, 0.93), (W, 0.04)]

    def pt(a, b, t, y, d):
        x, z = a
        u, v = b
        l = sqrt((u - x) ** 2 + (v - z) ** 2)
        return (x + (u - x) * t - (v - z) * d / l, y, z + (v - z) * t + (u - x) * d / l)
    for i in range(3):
        a = P[i]
        b = P[i + 1]

        def face(l, r, y, h, d, c):
            front.poly([pt(a, b, l, y, d), pt(a, b, r, y, d), pt(a, b, r, h, d), pt(a, b, l, h, d)], c)
        face(0, 1, 3.38, 7.95, 0, sage)
        face(0.1, 0.9, 4.14, 6.64, 0.018, glass)
        face(0.1, 0.9, 6.84, 7.54, 0.018, '365561')
        for t in [0.075, 0.925]:
            front.beam(pt(a, b, t, 3.49, 0.07), pt(a, b, t, 7.81, 0.07), 0.105, trim)
        for y in [3.49, 4.04, 5.45, 6.73, 7.61, 7.83]:
            front.beam(pt(a, b, 0, y, 0.075), pt(a, b, 1, y, 0.075), 0.105, trim)
        for y, h in [(3.59, 3.95), (3.95, 3.59)]:
            front.beam(pt(a, b, 0.15, y, 0.065), pt(a, b, 0.85, h, 0.065), 0.05, trim)
        front.beam(pt(a, b, 0, 7.96, 0.12), pt(a, b, 1, 7.96, 0.12), 0.18, warm)
        front.poly([pt(a, b, 0, 8.02, 0.14), pt(a, b, 1, 8.02, 0.14), (6.42, H, -0.32)], ['905B49', '814A3E', '704238'][i])
    front.poly([(x, 3.38, z) for x, z in P], '766959')
    for x, z in P:
        front.box(x - 0.075, x + 0.075, 7.72, 8.02, z + 0.08, z + 0.22, trim)
    for x in [0.24, 1.07, 1.92, 2.76, 3.6, 4.92]:
        front.box(x - 0.065, x + 0.065, 7.46, 7.78, 0.17, 0.32, trim)
    front.poly([(5.05, 8.02, 0.13), (6.42, H, -0.32), (6.42, 8.02, -1.64)], '784439')
    front.poly([(W + 0.1, 8.02, 0.13), (6.42, 8.02, -1.64), (6.42, H, -0.32)], '6B4037')
