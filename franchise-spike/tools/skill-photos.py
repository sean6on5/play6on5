# Makes src/skill-photos-data.ts from "Photos for Hockey Cards/{Skaters,Goalies}/Left/*.bmp" (Sean
# 2026-12-10): each BMP's colour numbers are the team uniform's colour slots (Palette.bmp's order,
# 0 see-through), kept as they are. Run again after changing a picture:
#   python tools/skill-photos.py
import base64, os
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.join(here, '..', '..', 'Photos for Hockey Cards')
out = ['// Made by tools/skill-photos.py from "Photos for Hockey Cards" (left-handed; the right-handed are mirrored).',
       '// Pixels: the uniform\'s colour slots, one byte each, row by row, base64.',
       'export const SKILL_PHOTO_DATA: Record<\'skater\' | \'goalie\', Record<string, { width: number; height: number; pixels: string }>> = {']
for kind, folder in (('skater', 'Skaters'), ('goalie', 'Goalies')):
    out.append(f'  {kind}: {{')
    d = os.path.join(root, folder, 'Left')
    for f in sorted(os.listdir(d)):
        if not f.lower().endswith('.bmp'): continue
        im = Image.open(os.path.join(d, f))
        assert im.mode == 'P', f
        px = bytes(v & 15 for v in im.tobytes())
        out.append(f"    '{f[:-4]}': {{ width: {im.width}, height: {im.height}, pixels: '{base64.b64encode(px).decode()}' }},")
    out.append('  },')
out.append('}')
open(os.path.join(here, '..', 'src', 'skill-photos-data.ts'), 'w', newline='\n').write('\n'.join(out) + '\n')
print('ok')
