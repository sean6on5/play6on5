# Makes public/templates/strip-swos.idx from "94 Strip SWOS.bmp": each of its coded colours is a
# strip colour slot (games.ts stripColorLabels). Its one shared colour, yellow, covers the blade (1)
# and the boots and gloves (2): those few blade pixels take NOSE4Web's strip.idx's slot.
import sys
from PIL import Image
CODE = {(144,252,248):0, (248,252,0):2, (0,252,0):3, (0,252,248):4, (0,0,248):5, (248,0,248):6, (248,252,248):7,
        (104,0,0):8, (104,108,0):9, (248,0,0):10, (0,108,0):10, (0,108,104):11, (0,0,104):12, (104,0,104):13,
        (0,0,0):14, (104,108,104):15}
img = Image.open(sys.argv[1]).convert('RGB'); w, h = img.size; px = img.load()
ref = open(sys.argv[2], 'rb').read()
out = bytearray([w & 255, w >> 8, h & 255, h >> 8])
for y in range(h):
    for x in range(w):
        c = CODE[px[x, y]]
        if c == 2 and ref[4 + y * w + x] == 1: c = 1
        out.append(c)
open(sys.argv[3], 'wb').write(out)
print('differs from strip.idx at', sum(1 for i in range(w*h) if out[4+i] != ref[4+i]), 'pixels')
