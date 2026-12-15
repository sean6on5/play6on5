import { LOGO_SIZE, snesLogoFromImage, snesLogoTiles } from '../../../NOSE4Web Source/src/core/snespictures'
import { bitmapOf, trimmed } from './image-file'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'
// Shrinking a picture (a team's logo as a PNG, say) to the game's small logos, keeping the logo's
// own colours: the picture's few main colours are found first (at most `colours` of them), then
// each small pixel takes whichever of them covers most of its patch of the big picture, and is
// see-through where less than half of the patch is logo. No in-between colours, so the edges stay
// crisp and the colours stay the team's (Sean, 2026-11-23: "B, because it's more adaptable to the
// jersey color limitations").

export interface LogoSource {
  width: number
  height: number
  label: Int8Array          // each pixel: its colour's number, or -1 for see-through
  colours: [number, number, number][]
  counts: number[]          // how much of the picture each colour covers
  found: number             // the picture's own main colours (before any limit)
}

// The picture, at most 1024 pixels a side (larger ones are scaled down first without blending, so
// their colours stay exact).
export async function readLogoSource(file: Blob): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  const bmp = trimmed(await bitmapOf(file))   // without see-through margins
  const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height))
  const width = Math.max(1, Math.round(bmp.width * k)), height = Math.max(1, Math.round(bmp.height * k))
  const c = document.createElement('canvas'); c.width = width; c.height = height
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(bmp, 0, 0, width, height)
  return { rgba: g.getImageData(0, 0, width, height).data, width, height }
}

// The picture's main colours, at most `most`: the commonest first, a colour close to one already
// taken counting for it (edges blend two colours), then refined so each is the middle of the
// pixels nearest it.
export function logoSource(rgba: Uint8ClampedArray, width: number, height: number, most: number): LogoSource {
  const n = width * height
  const hist = new Map<number, number>()
  let opaque = 0
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 128) continue
    opaque++
    const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]
    hist.set(key, (hist.get(key) ?? 0) + 1)
  }
  const sorted = [...hist].sort((a, b) => b[1] - a[1])
  const rgb = (key: number): [number, number, number] => [(key >> 16) & 255, (key >> 8) & 255, key & 255]
  const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  // The picture's own main colours: each covering 0.5% or more, not close to a commoner one.
  const pick = (limit: number, near: number) => {
    const out: [number, number, number][] = []
    for (const [key, count] of sorted) {
      if (out.length >= limit) break
      const c = rgb(key)
      if (out.some((o) => dist(o, c) < near)) continue
      if (count < opaque * 0.005 && out.length > 0) break
      out.push(c)
    }
    return out
  }
  const found = pick(64, 40 * 40).length
  let colours = pick(Math.max(1, most), 40 * 40)
  // Fewer than asked (a photo, say): the commonest colours further apart are allowed.
  if (colours.length < Math.min(most, found)) colours = pick(Math.max(1, most), 16 * 16)
  // Refine: each colour moves to the middle of its pixels (weighted by how often each appears).
  for (let round = 0; round < 4 && colours.length > 1; round++) {
    const sum = colours.map(() => [0, 0, 0, 0])
    for (const [key, count] of sorted.slice(0, 4096)) {
      const c = rgb(key)
      let best = 0, bd = Infinity
      colours.forEach((o, k) => { const d = dist(o, c); if (d < bd) { bd = d; best = k } })
      sum[best][0] += c[0] * count; sum[best][1] += c[1] * count; sum[best][2] += c[2] * count; sum[best][3] += count
    }
    // The main colours themselves stay exact where they're most of their group.
    colours = colours.map((o, k) => {
      const s = sum[k]; if (!s[3]) return o
      const exact = hist.get((o[0] << 16) | (o[1] << 8) | o[2]) ?? 0
      return exact > s[3] * 0.5 ? o : [Math.round(s[0] / s[3]), Math.round(s[1] / s[3]), Math.round(s[2] / s[3])] as [number, number, number]
    })
  }
  const label = new Int8Array(n).fill(-1)
  const counts = colours.map(() => 0)
  const nearestCache = new Map<number, number>()
  for (let i = 0; i < n; i++) {
    if (rgba[i * 4 + 3] < 128) continue
    const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]
    let best = nearestCache.get(key)
    if (best === undefined) {
      const c = rgb(key); let bd = Infinity; best = 0
      colours.forEach((o, k) => { const d = dist(o, c); if (d < bd) { bd = d; best = k } })
      nearestCache.set(key, best)
    }
    label[i] = best; counts[best]++
  }
  return { width, height, label, colours, counts, found }
}

// The picture shrunk into a box of `width` by `height`, `size` across at most (its shape kept,
// centred), each pixel the colour that covers most of its patch, see-through where less than half
// is logo.
export function shrinkLogo(src: LogoSource, width: number, height: number, size?: { w: number; h: number }): Uint8ClampedArray {
  const maxW = size?.w ?? width, maxH = size?.h ?? height
  const k = Math.min(maxW / src.width, maxH / src.height)
  const fw = Math.max(1, Math.round(src.width * k)), fh = Math.max(1, Math.round(src.height * k))
  const ox = Math.floor((width - fw) / 2), oy = Math.floor((height - fh) / 2)
  const L = src.colours.length + 1
  const cover = new Float32Array(fw * fh * L)
  // Each big pixel's share of each small pixel it overlaps.
  const sx = fw / src.width, sy = fh / src.height
  for (let y = 0; y < src.height; y++) {
    const y0 = y * sy, y1 = (y + 1) * sy
    for (let ty = Math.floor(y0); ty < Math.min(fh, Math.ceil(y1)); ty++) {
      const wy = Math.min(y1, ty + 1) - Math.max(y0, ty)
      if (wy <= 0) continue
      for (let x = 0; x < src.width; x++) {
        const lab = src.label[y * src.width + x] + 1
        const x0 = x * sx, x1 = (x + 1) * sx
        for (let tx = Math.floor(x0); tx < Math.min(fw, Math.ceil(x1)); tx++) {
          const wx = Math.min(x1, tx + 1) - Math.max(x0, tx)
          if (wx > 0) cover[(ty * fw + tx) * L + lab] += wx * wy
        }
      }
    }
  }
  const out = new Uint8ClampedArray(width * height * 4)
  for (let ty = 0; ty < fh; ty++) for (let tx = 0; tx < fw; tx++) {
    const at = (ty * fw + tx) * L
    let logo = 0, best = 1, bc = -1
    for (let l = 1; l < L; l++) { logo += cover[at + l]; if (cover[at + l] > bc) { bc = cover[at + l]; best = l } }
    if (logo < (logo + cover[at]) / 2 || logo === 0) continue
    const [r, g, b] = src.colours[best - 1], o = ((ty + oy) * width + tx + ox) * 4
    out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255
  }
  return out
}

// The menu logo from a picture: the largest it can be (the slot is 56x56) with no more different
// 8x8 squares than the ROM allows a logo.
export function menuLogoFrom(src: LogoSource): { picture: Picture; palette: number[]; size: number } {
  let last: ReturnType<typeof snesLogoFromImage> | null = null
  for (let size = LOGO_SIZE; size >= 24; size -= 2) {
    const made = snesLogoFromImage(shrinkLogo(src, LOGO_SIZE, LOGO_SIZE, { w: size, h: size }), LOGO_SIZE, LOGO_SIZE)
    last = made
    const t = snesLogoTiles(made.picture)
    if (t && t.tiles <= t.most) return { picture: made.picture, palette: made.palette, size }
  }
  throw new Error(last ? 'This picture has too much detail for a menu logo, even small.' : 'No picture.')
}
