// A colour picker in the page, for console colours.
// - Panels by colour family (reds, oranges, yellows, greens, teals, blues, purples, pinks), each
//   light at the top to dark at the bottom and greyish on the left to bright on the right, and a
//   row of greys: a click picks the console colour nearest the cell.
// - A slider for each of red, green and blue, in the console's own levels.
// - Colours already used (the uniforms' own), to pick again.
// - A picture to take colours from (an eyedropper): load a photo of a uniform and click on it; the
//   console colour nearest the pixel is picked. The picture stays loaded while the page is open.
//   Where the browser has one, an eyedropper for anywhere on the screen too.
import { GENESIS_COLORS, type ColorFormat, type Levels } from '../../../NOSE4Web Source/src/core/color'

const CELL = 11
const FAMILIES: [string, number][] = [['Reds', 0], ['Oranges', 24], ['Yellows', 50], ['Greens', 125], ['Teals', 178], ['Blues', 220], ['Purples', 270], ['Pinks', 322]]
const SATS = [0.18, 0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1]
const LIGHTS = [0.88, 0.78, 0.66, 0.54, 0.43, 0.32, 0.22, 0.12]
const GREYS = 16

export interface PickerOptions {
  title: string
  word: number
  format?: ColorFormat                  // the console's colours (Genesis by default)
  onInput?: (word: number) => void      // while a slider is moving
  onPick: (word: number) => void        // a colour chosen
  used?: { label: string; word: number }[]   // colours already picked, to pick again
}

// The picture to take colours from, kept while the page is open.
let reference: { url: string; name: string } | null = null

const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

export function colourPicker(host: HTMLElement, opt: PickerOptions) {
  const fmt = opt.format ?? GENESIS_COLORS
  const top = fmt.top
  const rgbOf = (l: Levels) => l.map((v) => Math.round((v * 255) / top))
  const hexOf = (l: Levels) => '#' + rgbOf(l).map((v) => v.toString(16).padStart(2, '0')).join('')
  const levelsOfRgb = (rgb: number[]) => rgb.map((v) => Math.max(0, Math.min(top, Math.round((v * top) / 255)))) as Levels
  let levels = fmt.levels(opt.word) as Levels

  // The cells: 4 panels across, 2 down, 8 by 8 each; then the greys under them.
  const cells: { x: number; y: number; w: number; h: number; levels: Levels }[] = []
  FAMILIES.forEach(([, hue], p) => {
    const px = (p % 4) * 8, py = Math.floor(p / 4) * 8
    LIGHTS.forEach((l, row) => SATS.forEach((s, col) => {
      cells.push({ x: (px + col) * CELL, y: (py + row) * CELL, w: CELL, h: CELL, levels: levelsOfRgb(hsl(hue, s, l)) })
    }))
  })
  const greyW = (32 * CELL) / GREYS
  for (let i = 0; i < GREYS; i++) {
    const v = Math.round((i * 255) / (GREYS - 1))
    cells.push({ x: i * greyW, y: 16 * CELL + 6, w: greyW, h: CELL + 3, levels: levelsOfRgb([v, v, v]) })
  }
  const height = 16 * CELL + 6 + CELL + 3

  // Grouped by what they're from (the label before its colon: "Home", "Away", an alternate's name),
  // each colour once in its group (Sean 2026-11-27).
  const used = opt.used ?? []
  const groups: { name: string; items: { label: string; word: number }[] }[] = []
  for (const u of used) {
    const name = u.label.includes(':') ? u.label.slice(0, u.label.indexOf(':')) : ''
    let g = groups.find((x) => x.name === name)
    if (!g) groups.push(g = { name, items: [] })
    if (!g.items.some((v) => v.word === u.word)) g.items.push(u)
  }
  host.innerHTML = `<div class="te-picker">
    <div class="te-picker-head"><span class="te-swatch te-swatch-big"></span><b class="te-picker-title"></b> <span class="note te-picker-hex"></span></div>
    <div class="te-picker-body">
      <div>
        <canvas class="px te-picker-grid" width="${32 * CELL}" height="${height}"></canvas>
      </div>
      <div class="te-sliders">${['Red', 'Green', 'Blue'].map((c, i) =>
        `<label><span>${c}</span><input type="range" min="0" max="${top}" step="1" data-level="${i}"><b data-value="${i}"></b></label>`).join('')}
        ${used.length ? `<div class="te-used"><div class="note">Colours already picked</div>${groups.map((g) => `<div class="te-used-group">${g.name ? `<span class="te-used-name">${g.name.replace(/</g, '&lt;')}</span>` : ''}${g.items.map((u) =>
          `<span class="te-swatch te-used-swatch" data-used="${u.word}" title="${u.label.replace(/"/g, '&quot;')}" style="background:${hexOf(fmt.levels(u.word) as Levels)}"></span>`).join('')}</div>`).join('')}</div>` : ''}
      </div>
      <div class="te-eyedrop">
        <div class="note">Colours from a picture: load one (a photo of a uniform, say), then click on it.</div>
        <p><label class="button small">Load a picture...<input type="file" accept="image/*" hidden data-ref-file></label>
          ${reference ? '<button class="small" data-ref-clear>Remove it</button>' : ''}
          ${'EyeDropper' in window ? '<button class="small" data-screen-drop>Pick from the screen</button>' : ''}</p>
        ${reference ? `<div class="te-ref"><img data-ref src="${reference.url}" alt="${reference.name.replace(/"/g, '&quot;')}" draggable="false"><div class="note" data-ref-hover>Click a colour on the picture.</div></div>` : ''}
      </div>
    </div></div>`
  host.querySelector('.te-picker-title')!.textContent = opt.title
  const grid = host.querySelector<HTMLCanvasElement>('canvas')!
  const g = grid.getContext('2d')!
  const dist = (a: Levels, b: Levels) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
  const drawGrid = () => {
    g.clearRect(0, 0, grid.width, grid.height)
    for (const c of cells) { g.fillStyle = hexOf(c.levels); g.fillRect(c.x, c.y, c.w, c.h) }
    // Thin lines between the panels; the cell nearest the colour ringed.
    g.fillStyle = '#000'
    for (let i = 1; i < 4; i++) g.fillRect(i * 8 * CELL - 1, 0, 2, 16 * CELL)
    g.fillRect(0, 8 * CELL - 1, grid.width, 2)
    const near = cells.reduce((a, b) => (dist(b.levels, levels) < dist(a.levels, levels) ? b : a))
    g.lineWidth = 2; g.strokeStyle = '#fff'; g.strokeRect(near.x + 1, near.y + 1, near.w - 2, near.h - 2)
    g.strokeStyle = '#000'; g.strokeRect(near.x - 1, near.y - 1, near.w + 2, near.h + 2)
  }
  const show = () => {
    host.querySelector<HTMLElement>('.te-swatch-big')!.style.background = hexOf(levels)
    host.querySelector('.te-picker-hex')!.textContent = `${hexOf(levels).toUpperCase()} - levels ${levels.join(' ')}`
    host.querySelectorAll<HTMLInputElement>('[data-level]').forEach((s) => { s.value = String(levels[Number(s.dataset.level)]) })
    host.querySelectorAll<HTMLElement>('[data-value]').forEach((v) => { v.textContent = String(levels[Number(v.dataset.value)]) })
    drawGrid()
  }
  const choose = (l: Levels) => { levels = l.slice() as Levels; show(); opt.onPick(fmt.word(levels)) }
  show()
  grid.addEventListener('mousemove', (e) => {
    const rect = grid.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 32, y = ((e.clientY - rect.top) / rect.height) * grid.height
    grid.title = y >= 16 * CELL ? 'Greys' : FAMILIES[Math.floor(x / 8) + (y >= 8 * CELL ? 4 : 0)]?.[0] ?? ''
  })
  grid.addEventListener('click', (e) => {
    const rect = grid.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * grid.width, y = ((e.clientY - rect.top) / rect.height) * grid.height
    const cell = cells.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h)
    if (cell) choose(cell.levels)
  })
  host.querySelectorAll<HTMLInputElement>('[data-level]').forEach((s) => {
    s.addEventListener('input', () => { levels[Number(s.dataset.level)] = Number(s.value); show(); opt.onInput?.(fmt.word(levels)) })
    s.addEventListener('change', () => opt.onPick(fmt.word(levels)))
  })
  host.querySelectorAll<HTMLElement>('[data-used]').forEach((sw) => sw.addEventListener('click', () => choose(fmt.levels(Number(sw.dataset.used)) as Levels)))

  // The picture: a click takes the colour under the pointer (as the browser draws it).
  host.querySelector<HTMLInputElement>('[data-ref-file]')!.addEventListener('change', (e) => {
    const file = (e.target as HTMLInputElement).files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => { reference = { url: String(reader.result), name: file.name }; colourPicker(host, { ...opt, word: fmt.word(levels) }) }
    reader.readAsDataURL(file)
  })
  host.querySelector('[data-ref-clear]')?.addEventListener('click', () => { reference = null; colourPicker(host, { ...opt, word: fmt.word(levels) }) })
  host.querySelector('[data-screen-drop]')?.addEventListener('click', async () => {
    try {
      const { sRGBHex } = await new (window as unknown as { EyeDropper: new () => { open(): Promise<{ sRGBHex: string }> } }).EyeDropper().open()
      const n = parseInt(sRGBHex.slice(1), 16)
      choose(levelsOfRgb([(n >> 16) & 255, (n >> 8) & 255, n & 255]))
    } catch { /* cancelled */ }
  })
  const img = host.querySelector<HTMLImageElement>('[data-ref]')
  if (img) {
    const canvas = document.createElement('canvas'), c2 = canvas.getContext('2d', { willReadFrequently: true })!
    const ready = () => { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; c2.drawImage(img, 0, 0) }
    if (img.complete) ready(); else img.addEventListener('load', ready)
    const at = (e: MouseEvent): Levels => {
      const r = img.getBoundingClientRect()
      const x = Math.floor(((e.clientX - r.left) / r.width) * canvas.width), y = Math.floor(((e.clientY - r.top) / r.height) * canvas.height)
      const d = c2.getImageData(Math.max(0, Math.min(canvas.width - 1, x)), Math.max(0, Math.min(canvas.height - 1, y)), 1, 1).data
      return levelsOfRgb([d[0], d[1], d[2]])
    }
    const hover = host.querySelector<HTMLElement>('[data-ref-hover]')!
    img.addEventListener('mousemove', (e) => {
      const l = at(e)
      hover.innerHTML = `<span class="te-swatch" style="background:${hexOf(l)}"></span> ${hexOf(l).toUpperCase()} (the nearest the game has)`
    })
    img.addEventListener('mouseleave', () => { hover.textContent = 'Click a colour on the picture.' })
    img.addEventListener('click', (e) => choose(at(e)))
  }
}
