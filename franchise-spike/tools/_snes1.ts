import fs from 'node:fs'
import { PNG } from 'pngjs'
import { Snes, SNES_PAD } from '../src/snes.js'
Snes.log = (l: number, m: string) => { if (l >= 2) console.log('log', l, m) }
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.load(new Uint8Array(fs.readFileSync(process.env.ROM!)))
console.log('fps', s.fps, 'rate', s.sampleRate, 'sram', s.x.sx_sram_size())
const shot = (n: string) => { const v = s.video(); const png = new PNG({ width: v.width, height: v.height }); png.data = Buffer.from(v.data); fs.writeFileSync(n, PNG.sync.write(png)) }
let t = Date.now()
for (let f = 1; f <= 1800; f++) { s.frame(); if (f % 300 === 0) shot(`/tmp/sn-${f}.png`) }
console.log('1800 frames drawn in', Date.now() - t, 'ms', s.video().width, 'x', s.video().height)
s.setSkipVideo(true); t = Date.now(); for (let f = 0; f < 1800; f++) s.frame(); console.log('1800 frames skipped in', Date.now() - t, 'ms')
