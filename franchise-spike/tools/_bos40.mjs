import fs from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
// The logo's content, cropped, drawn N by N in black, gold and white.
const svg = fs.readFileSync(process.argv[2], 'utf8'), N = Number(process.argv[3] ?? 40)
const big = new Resvg(svg, { fitTo: { mode: 'width', value: 1000 } }).render()
const bp = big.pixels
let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
for (let y = 0; y < big.height; y++) for (let x = 0; x < big.width; x++) if (bp[(y * big.width + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
const side = Math.max(x1 - x0 + 1, y1 - y0 + 1), scale = N / side
const width = Math.round(big.width * scale)
const img = new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render()
const ip = img.pixels
const ox = Math.round(x0 * scale - (N - (x1 - x0 + 1) * scale) / 2), oy = Math.round(y0 * scale - (N - (y1 - y0 + 1) * scale) / 2)
const pal = { k: [1, 1, 1], g: [255, 184, 28], w: [255, 255, 255] }
const rows = []
for (let y = 0; y < N; y++) {
  let r = ''
  for (let x = 0; x < N; x++) {
    const sx = x + ox, sy = y + oy
    if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) { r += '.'; continue }
    const i = (sy * img.width + sx) * 4
    if (ip[i + 3] < 128) { r += '.'; continue }
    let best = 'k', bd = Infinity
    for (const [k, c] of Object.entries(pal)) { const d = (c[0] - ip[i]) ** 2 + (c[1] - ip[i + 1]) ** 2 + (c[2] - ip[i + 2]) ** 2; if (d < bd) { bd = d; best = k } }
    r += best
  }
  rows.push(r)
}
console.log(JSON.stringify({ W: N, H: N, rows }))
