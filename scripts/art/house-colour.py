"""Turn yellow and green into Smarter.Poker blues in source files, in place.

Dan: "we don't use yellow anywhere on smarter.poker" and "we don't use green anywhere
either!". Each colour keeps its brightness, so contrast does not change.

  python3 scripts/art/house-colour.py <file ...>
"""
import colorsys
import re
import sys

COLOUR = re.compile(r'#([0-9a-fA-F]{6})(?![0-9a-zA-Z_-])|#([0-9a-fA-F]{3})(?![0-9a-zA-Z_-])|(rgba?\(\s*)(\d+)(\s*,\s*)(\d+)(\s*,\s*)(\d+)')


def house(r, g, b):
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    if not (v > .25 and ((s > .12 and 70 <= h * 360 < 172) or (s > .28 and 28 < h * 360 < 70))):
        return None
    hue, sat = (207 / 360, min(s, .72)) if h * 360 >= 70 else (212 / 360, min(s, .22))
    return [round(c * 255) for c in colorsys.hsv_to_rgb(hue, sat, v)]


def swap(m):
    if m[3]:
        new = house(int(m[4]), int(m[6]), int(m[8]))
        return f'{m[3]}{new[0]}{m[5]}{new[1]}{m[7]}{new[2]}' if new else m[0]
    digits = m[1] or ''.join(c * 2 for c in m[2])
    new = house(*(int(digits[i:i + 2], 16) for i in (0, 2, 4)))
    return '#%02x%02x%02x' % tuple(new) if new else m[0]


if __name__ == '__main__':
    for name in sys.argv[1:]:
        with open(name, encoding='utf-8') as f:
            old = f.read()
        new = COLOUR.sub(swap, old)
        if new != old:
            with open(name, 'w', encoding='utf-8') as f:
                f.write(new)
            print('changed', name)
