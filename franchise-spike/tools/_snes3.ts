import fs from 'node:fs'
import { PNG } from 'pngjs'
import { Snes, SNES_PAD } from '../src/snes.js'
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.load(new Uint8Array(fs.readFileSync('/tmp/edm-tor.sfc')))
const run = (n: number, pad = 0) => { for (let i = 0; i < n; i++) { s.setPad(0, pad); s.frame() } s.setPad(0, 0) }
const shot = (n: string) => { const v = s.video(); const png = new PNG({ width: v.width, height: v.height }); png.data = Buffer.from(v.data); fs.writeFileSync(n, PNG.sync.write(png)) }
run(400); run(4, SNES_PAD.START); run(200)           // Game Setup -> Player Select
run(4, SNES_PAD.LEFT); run(30)                       // controller 1 to Not Playing: CPU v CPU
shot('/tmp/sc-ps.png')
run(4, SNES_PAD.START); run(240); run(4, SNES_PAD.START); run(240); run(4, SNES_PAD.START); run(120); run(4, SNES_PAD.START); run(120); shot("/tmp/sc-start.png")
const snaps: { f: number; ram: Uint8Array; sram: Uint8Array }[] = []
s.setSkipVideo(true)
for (let k = 0; k < 40; k++) { run(300); snaps.push({ f: s.frameCount, ram: s.ram(), sram: s.sram() }) }
s.setSkipVideo(false); run(1); shot('/tmp/sc-end.png')
fs.writeFileSync('/tmp/snaps.json', JSON.stringify(snaps.map((x) => ({ f: x.f, ram: Buffer.from(x.ram).toString('base64'), sram: Buffer.from(x.sram).toString('base64') }))))
s.saveState && fs.writeFileSync('/tmp/sc-state.bin', s.saveState())
