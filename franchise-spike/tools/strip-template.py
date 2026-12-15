# Makes public/templates/strip-modern.idx from "Modern Strip.bmp" and "Palette.bmp": Palette.bmp's 16
# pixels are the strip colour slots 0-15 in order (as NOSE4Web reads a team's palette), and each pixel
# of the strip is the slot whose colour it has. A pixel a step off a palette colour (a stray from
# editing) takes the nearest one.
import sys
from PIL import Image
strip = Image.open(sys.argv[1]).convert('RGB'); pal = Image.open(sys.argv[2]).convert('RGB')
slots = [pal.getpixel((x, 0)) for x in range(16)]
w, h = strip.size
out = bytearray([w & 255, w >> 8, h & 255, h >> 8]); near = 0
for y in range(h):
    for x in range(w):
        c = strip.getpixel((x, y))
        if c in slots: out.append(slots.index(c)); continue
        near += 1
        out.append(min(range(16), key=lambda i: sum((a - b) ** 2 for a, b in zip(c, slots[i]))))
open(sys.argv[3], 'wb').write(out)
print(f'{w}x{h}, {near} pixel(s) matched to the nearest slot')
