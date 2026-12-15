import fs from 'node:fs'
import { PNG } from 'pngjs'
import { Snes, SNES_PAD } from '../src/snes.js'
const s: any = await Snes.create(new Uint8Array(fs.readFileSync('public/snes9x.wasm')))
s.load(new Uint8Array(fs.readFileSync('/tmp/edm-tor.sfc')))
s.loadState(new Uint8Array(fs.readFileSync('/tmp/sc-state.bin')))
const W = (a: number) => s.sramWord(a < 0x2000 ? a + 0x6000 : a & 0xffff)
const shot = (n: string) => { const v = s.video(); const png = new PNG({ width: v.width, height: v.height }); png.data = Buffer.from(v.data); fs.writeFileSync(n, PNG.sync.write(png)) }
let last = '', shots = 0, press = 0
s.setSkipVideo(true)
for (let f = 0; f < 60 * 60 * 14; f++) {
  const st = { gsp: W(0x1630), clock: W(0x1632), gmode: W(0x15D4).toString(16), inter: W(0x1A10), lastp: s.sramByte(0x1EAD + 0x6000), clk: W(0x15D6), score: `${W(0x178E)}-${W(0x1790)}` }
  const key = `${st.gsp} ${st.gmode} ${st.inter} ${st.lastp} ${st.score}`
  if (key !== last || f % 3600 === 0) { console.log(f, JSON.stringify(st)); last = key }
  // While the clock has been stopped a long time with no play, try Start (intermissions wait for it).
  const pad = st.inter === 1 && f % 120 < 3 ? SNES_PAD.START : 0
  if (pad) press++
  s.setPad(0, pad); s.frame()
  if ((f % 9000) === 8999 && shots < 10) { s.setSkipVideo(false); s.frame(); shot(`/tmp/se-${shots++}.png`); s.setSkipVideo(true) }
}
console.log('presses', press)
s.setSkipVideo(false); s.frame(); shot('/tmp/se-end.png')
