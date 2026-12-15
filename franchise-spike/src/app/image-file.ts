// A picture file ready to draw. PNG, GIF, JPEG and the like go straight through createImageBitmap;
// an SVG (Sean 2026-11-27: SVGs wouldn't import; createImageBitmap can't read them) is drawn at
// 1024 pixels on its longer side, its shape from its width and height or its viewBox.
export async function bitmapOf(file: Blob): Promise<ImageBitmap | HTMLCanvasElement> {
  const svg = file.type === 'image/svg+xml' || /\.svg$/i.test((file as File).name ?? '')
  if (!svg) return createImageBitmap(file)
  const text = await file.text()
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), root = doc.documentElement
  const num = (v: string | null) => { const n = parseFloat(v ?? ''); return Number.isFinite(n) && n > 0 && !/%$/.test(v ?? '') ? n : 0 }
  const box = (root.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
  let w = num(root.getAttribute('width')) || box[2] || 512, h = num(root.getAttribute('height')) || box[3] || 512
  const k = 1024 / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k)
  root.setAttribute('width', String(w)); root.setAttribute('height', String(h))
  if (!root.getAttribute('viewBox') && box.length < 4) root.setAttribute('viewBox', `0 0 ${w / k} ${h / k}`)
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' }))
  try {
    const img = new Image(); img.src = url
    await img.decode()
    const c = document.createElement('canvas'); c.width = w; c.height = h
    c.getContext('2d')!.drawImage(img, 0, 0, w, h)
    return c
  } finally { URL.revokeObjectURL(url) }
}

// The picture without its see-through margins (Sean 2026-11-27: an SVG logo with room around it
// came in small), so it's scaled to fill the space; unchanged if it has none.
export function trimmed(src: ImageBitmap | HTMLCanvasElement): ImageBitmap | HTMLCanvasElement {
  const w = src.width, h = src.height
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!; g.drawImage(src, 0, 0)
  const a = g.getImageData(0, 0, w, h).data
  let x0 = w, y0 = h, x1 = -1, y1 = -1
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[(y * w + x) * 4 + 3] >= 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 < 0 || (x0 === 0 && y0 === 0 && x1 === w - 1 && y1 === h - 1)) return src
  const out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height)
  return out
}
