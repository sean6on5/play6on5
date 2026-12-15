// Drawing a logo pixel by pixel: NOSE4Web's PixelEditor (src/PixelEditor.tsx), here without React.
// Pencil, eraser, fill, pick a colour, line, rectangle and filled rectangle (keys P E F I L R B);
// mirror left and right; grid; zoom; flip; move a pixel at a time; undo and redo; the colours it
// may paint with, and its own colours to change; what the game's limits make of it as it's drawn
// (a stroke that goes past them is taken back). Nothing is kept until "Keep it".
import { colorRgb, SNES_COLORS, type ColorFormat } from '../../../NOSE4Web Source/src/core/color'
import type { Picture } from '../../../NOSE4Web Source/src/core/graphics'
import { fillPoints, flipped, linePoints, mirrored, paint, pixelAt, rectanglePoints, shifted, type Point } from '../../../NOSE4Web Source/src/core/paint'
import { colourPicker } from './colour-picker'
import { esc } from './views'

type Tool = 'pencil' | 'eraser' | 'fill' | 'picker' | 'line' | 'rectangle' | 'box'
const TOOLS: { tool: Tool; label: string; key: string }[] = [
  { tool: 'pencil', label: 'Pencil', key: 'p' },
  { tool: 'eraser', label: 'Eraser', key: 'e' },
  { tool: 'fill', label: 'Fill', key: 'f' },
  { tool: 'picker', label: 'Pick a colour', key: 'i' },
  { tool: 'line', label: 'Line', key: 'l' },
  { tool: 'rectangle', label: 'Rectangle', key: 'r' },
  { tool: 'box', label: 'Filled rectangle', key: 'b' },
]

export interface PixelEditorOptions {
  title: string
  picture: Picture
  palette: number[]                 // what each pixel number shows
  format?: ColorFormat
  colours: number[]                 // the numbers it may paint with (0, see-through, always)
  editable?: number[]               // palette slots that can be changed here
  limit?: (picture: Picture) => { text: string; over: boolean } | null
  afterStroke?: (picture: Picture, points: Point[], colour: number) => Picture
  tidy?: (picture: Picture) => Picture
  seeThrough?: boolean              // 0 shows as see-through (default); else it's drawn in palette[0]
  note?: string
  onKeep: (picture: Picture, palette: number[]) => void
  onCancel: () => void
}

export function mountPixelEditor(host: HTMLElement, o: PixelEditorOptions) {
  const format = o.format ?? SNES_COLORS
  const see = o.seeThrough !== false
  let picture: Picture = { ...o.picture, pixels: o.picture.pixels.slice() }
  let palette = o.palette.slice()
  const undo: { picture: Picture; palette: number[] }[] = [], redo: typeof undo = []
  let tool: Tool = 'pencil', colour = o.colours[0] ?? 1
  let zoom = picture.width > 64 ? 6 : 8, grid = true, mirror = false
  let stroke: { start: Point; last: Point; base: Picture; points: Point[]; drawn: Picture } | null = null
  let message: { text: string; over: boolean } | null = null

  host.innerHTML = `<div class="pixel-editor" tabindex="-1">
    <h3>Drawing the ${esc(o.title.toLowerCase())}</h3>${o.note ? `<p class="note">${esc(o.note)}</p>` : ''}
    <p class="pe-tools">${TOOLS.map((t) => `<button class="small" data-tool="${t.tool}" title="${t.label} (${t.key.toUpperCase()})">${t.label}</button>`).join('')}</p>
    <p class="pe-tools">
      <label class="check"><input type="checkbox" data-mirror> Mirror left and right</label>
      <label class="check"><input type="checkbox" data-grid checked> Grid</label>
      <label>Zoom <select data-zoom>${[2, 4, 6, 8, 12, 16].map((z) => `<option value="${z}"${z === zoom ? ' selected' : ''}>${z}x</option>`).join('')}</select></label>
      <button class="small" data-flip="x">Flip left to right</button> <button class="small" data-flip="y">Flip upside down</button>
      <span class="pe-move"><button class="small" data-move="-1,0" title="Move the picture one pixel left">Left</button><button class="small" data-move="1,0" title="Move right">Right</button><button class="small" data-move="0,-1" title="Move up">Up</button><button class="small" data-move="0,1" title="Move down">Down</button></span>
      <button class="small" data-undo>Undo</button> <button class="small" data-redo>Redo</button>
    </p>
    <div class="pe-colours"></div>
    <div class="pe-area">
      <div class="pe-canvas checkered"><canvas tabindex="0"></canvas></div>
      <div class="pe-side"><p class="note">As it is in the game:</p><canvas class="pe-small checkered"></canvas><p class="pe-limit note"></p>
        ${o.editable?.length ? '<div class="pe-picker"></div>' : ''}</div>
    </div>
    <p><button class="primary" data-keep>Keep it</button> <button data-cancel>Cancel</button> <span class="note">Undo takes back one stroke at a time.</span></p>
  </div>`
  const root = host.querySelector<HTMLElement>('.pixel-editor')!
  const canvas = root.querySelector<HTMLCanvasElement>('.pe-canvas canvas')!
  const small = root.querySelector<HTMLCanvasElement>('.pe-small')!
  const limitEl = root.querySelector<HTMLElement>('.pe-limit')!

  const rgbOf = () => palette.map((w) => colorRgb(w, format))
  const draw = (shown: Picture) => {
    const { width, height } = shown, rgb = rgbOf()
    canvas.width = width * zoom; canvas.height = height * zoom
    const g = canvas.getContext('2d')!
    g.clearRect(0, 0, canvas.width, canvas.height)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const v = shown.pixels[y * width + x]
      if (v === 0 && see) continue
      const [r, gg, b] = rgb[v] ?? [255, 0, 255]
      g.fillStyle = `rgb(${r},${gg},${b})`; g.fillRect(x * zoom, y * zoom, zoom, zoom)
    }
    if (grid && zoom >= 4) {
      for (let x = 0; x <= width; x++) { g.fillStyle = x % 8 === 0 ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.12)'; g.fillRect(x * zoom - (x === width ? 1 : 0), 0, 1, height * zoom) }
      for (let y = 0; y <= height; y++) { g.fillStyle = y % 8 === 0 ? 'rgba(0,0,0,.45)' : 'rgba(0,0,0,.12)'; g.fillRect(0, y * zoom - (y === height ? 1 : 0), width * zoom, 1) }
    }
    small.width = width; small.height = height; small.style.width = `${width * 2}px`
    const s = small.getContext('2d')!, data = s.createImageData(width, height)
    shown.pixels.forEach((v, i) => { if (v !== 0 || !see) data.data.set([...(rgb[v] ?? [255, 0, 255]), 255], i * 4) })
    s.putImageData(data, 0, 0)
  }
  const showLimit = () => {
    const m = message ?? o.limit?.(picture) ?? null
    limitEl.textContent = m?.text ?? ''
    limitEl.className = `pe-limit ${m?.over ? 'error' : 'note'}`
  }
  const swatches = () => {
    const box = root.querySelector<HTMLElement>('.pe-colours')!
    const rows = palette.length > 16 ? [...new Set(o.colours.map((v) => v >> 4))] : [-1]
    const sw = (v: number) => `<button class="pe-swatch${v === colour && tool !== 'eraser' ? ' on' : ''}" data-colour="${v}" style="background:rgb(${colorRgb(palette[v] ?? 0, format).join(',')})" title="Colour ${palette.length > 16 ? `${v >> 4}.${v & 15}` : v}"></button>`
    box.innerHTML = `<button class="pe-swatch checkered${tool === 'eraser' ? ' on' : ''}" data-colour="erase" title="See-through (the eraser)"></button>`
      + rows.map((row) => `<span class="pe-row">${o.colours.filter((v) => row < 0 || v >> 4 === row).map(sw).join('')}</span>`).join('')
    box.querySelectorAll<HTMLButtonElement>('[data-colour]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.colour === 'erase') setTool('eraser')
      else { colour = Number(b.dataset.colour); if (tool === 'eraser' || tool === 'picker') tool = 'pencil' }
      refreshTools(); swatches(); picker()
    }))
  }
  // Its own colours, changed with the app's colour picker (the colour being painted with).
  const picker = () => {
    const pk = root.querySelector<HTMLElement>('.pe-picker')
    if (!pk || !o.editable?.includes(colour)) { if (pk) pk.innerHTML = '<p class="note">Pick one of its own colours above to change it.</p>'; return }
    colourPicker(pk, {
      title: `Colour ${colour}`, word: palette[colour], format,
      onInput: (w) => { palette = palette.slice(); palette[colour] = w; draw(picture) },
      onPick: (w) => { push(); palette = palette.slice(); palette[colour] = w; draw(picture); swatches() },
    })
  }
  const refreshTools = () => {
    root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === tool))
    root.querySelector<HTMLButtonElement>('[data-undo]')!.disabled = !undo.length
    root.querySelector<HTMLButtonElement>('[data-redo]')!.disabled = !redo.length
    canvas.style.cursor = tool === 'picker' ? 'copy' : 'crosshair'
  }
  const setTool = (t: Tool) => { tool = t; refreshTools(); swatches() }
  const push = () => { undo.push({ picture, palette }); redo.length = 0; refreshTools() }
  // A change kept, unless it goes past the game's limits.
  const commit = (next: Picture) => {
    const m = o.limit?.(next)
    if (m?.over) { message = m; draw(picture); showLimit(); message = null; return }
    push(); picture = next; draw(picture); showLimit()
  }
  const whole = (next: Picture) => commit(o.tidy ? o.tidy(next) : next)
  const painting = (base: Picture, points: Point[], value: number) => {
    const all = mirror ? mirrored(base, points) : points
    const next = paint(base, all, value)
    return o.afterStroke ? o.afterStroke(next, all, value) : next
  }
  const where = (e: PointerEvent): Point => {
    // Each axis by its own scale, inside any border, so a stretched canvas still lines up.
    const r = canvas.getBoundingClientRect()
    const kx = canvas.clientWidth / picture.width, ky = canvas.clientHeight / picture.height
    return [Math.floor((e.clientX - r.left - canvas.clientLeft) / kx), Math.floor((e.clientY - r.top - canvas.clientTop) / ky)]
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    const point = where(e), painted = tool === 'eraser' ? 0 : colour
    if (tool === 'picker') {
      const v = pixelAt(picture, point)
      if (v === 0) setTool('eraser'); else if (o.colours.includes(v)) { colour = v; setTool('pencil'); picker() }
      return
    }
    if (tool === 'fill') { commit(painting(picture, fillPoints(picture, point), painted)); return }
    canvas.setPointerCapture(e.pointerId)
    const first = painting(picture, [point], painted)
    stroke = { start: point, last: point, base: picture, points: [point], drawn: first }
    draw(first)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!stroke) return
    const point = where(e), painted = tool === 'eraser' ? 0 : colour
    if (point[0] === stroke.last[0] && point[1] === stroke.last[1]) return
    if (tool === 'pencil' || tool === 'eraser') {
      stroke.points.push(...linePoints(stroke.last, point).slice(1)); stroke.last = point
      stroke.drawn = painting(stroke.base, stroke.points, painted)
    } else {
      stroke.last = point
      const shape = tool === 'line' ? linePoints(stroke.start, point) : rectanglePoints(stroke.start, point, tool === 'box')
      stroke.drawn = painting(stroke.base, shape, painted)
    }
    draw(stroke.drawn)
  })
  const up = () => { if (!stroke) return; const d = stroke.drawn; stroke = null; commit(d) }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  root.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? doRedo : doUndo)(); return }
    const t = TOOLS.find((x) => x.key === e.key.toLowerCase())
    if (t && !e.ctrlKey && !e.metaKey) setTool(t.tool)
  })
  const doUndo = () => { const u = undo.pop(); if (!u) return; redo.push({ picture, palette }); picture = u.picture; palette = u.palette; draw(picture); swatches(); showLimit(); refreshTools() }
  const doRedo = () => { const r = redo.pop(); if (!r) return; undo.push({ picture, palette }); picture = r.picture; palette = r.palette; draw(picture); swatches(); showLimit(); refreshTools() }
  root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool as Tool)))
  root.querySelector<HTMLInputElement>('[data-mirror]')!.addEventListener('change', (e) => { mirror = (e.target as HTMLInputElement).checked })
  root.querySelector<HTMLInputElement>('[data-grid]')!.addEventListener('change', (e) => { grid = (e.target as HTMLInputElement).checked; draw(picture) })
  root.querySelector<HTMLSelectElement>('[data-zoom]')!.addEventListener('change', (e) => { zoom = Number((e.target as HTMLSelectElement).value); draw(picture) })
  root.querySelectorAll<HTMLButtonElement>('[data-flip]').forEach((b) => b.addEventListener('click', () => whole(flipped(picture, b.dataset.flip === 'x'))))
  root.querySelectorAll<HTMLButtonElement>('[data-move]').forEach((b) => b.addEventListener('click', () => { const [dx, dy] = b.dataset.move!.split(',').map(Number); whole(shifted(picture, dx, dy)) }))
  root.querySelector('[data-undo]')!.addEventListener('click', doUndo)
  root.querySelector('[data-redo]')!.addEventListener('click', doRedo)
  root.querySelector('[data-keep]')!.addEventListener('click', () => o.onKeep(picture, palette))
  root.querySelector('[data-cancel]')!.addEventListener('click', () => o.onCancel())
  draw(picture); swatches(); refreshTools(); showLimit(); picker()
  root.scrollIntoView({ block: 'nearest' })
}
