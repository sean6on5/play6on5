# Makes src/neutral-ice-logos.ts from Sean's BMPs: one colour, trimmed, in whole 8 by 8 squares,
# centred across and DOWN pixels below the middle (the game centres the picture a little above
# the faceoff circle's middle).
from PIL import Image
import math
BLUE=(74,148,181); WHITE=(255,255,255); DOWN=3
out=['// Neutral-site centre ice logos (Sean 2026-11-25), made by tools/neutral-ice/make.py from the BMPs',
'// there: one colour on the ice, in whole 8 by 8 squares, centred across and 3 pixels below the',
'// middle so they sit in the faceoff circle. Each row is hex, 1 bit a pixel.',
'export const NEUTRAL_ICE_RGB: [number, number, number] = [74, 148, 181]',
'export type NeutralLogo = "generic" | "ncaa" | "iihf" | "olympics"',
'export const NEUTRAL_ICE: Record<NeutralLogo, { width: number; height: number; rows: string[] }> = {']
for key,f in [('generic','Generic'),('ncaa','NCAA'),('iihf','IIHF'),('olympics','Olympics')]:
  im=Image.open(f'tools/neutral-ice/{f}.bmp').convert('RGB'); w,h=im.size
  d=lambda c,t: sum((a-b)**2 for a,b in zip(c,t))
  on={(x,y) for y in range(h) for x in range(w) if d(im.getpixel((x,y)),BLUE)<d(im.getpixel((x,y)),WHITE)}
  xs=[p[0] for p in on]; ys=[p[1] for p in on]
  mx=(min(min(xs), w-1-max(xs))//8)*8; cw=w-2*mx
  hc=max(ys)-min(ys)+1
  H=8*math.ceil((hc+2*DOWN)/8)
  top=round(H/2+DOWN-hc/2)
  rows=[]
  for y in range(H):
    sy=y-top+min(ys)
    bits=''.join('1' if (x,sy) in on else '0' for x in range(mx,mx+cw))
    rows.append('%0*x'%(cw//4,int(bits,2)))
  print(key,cw,H,top,hc)
  out.append(f'  {key}: {{ width: {cw}, height: {H}, rows: [{", ".join(chr(34)+r+chr(34) for r in rows)}] }},')
out.append('}')
open('src/neutral-ice-logos.ts','w').write('\n'.join(out)+'\n')
