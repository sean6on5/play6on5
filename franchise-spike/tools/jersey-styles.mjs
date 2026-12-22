// Jersey styles: the default uniforms the NCAA expansion presets are built from (Sean, 2026-12-21).
// A style says which team colour each part of the SNES uniform gets; styleUniforms() makes a team's
// two uniforms (dark, then light: a team look's 32-colour palette) from its primary and secondary.
//
//   import { STYLES, styleUniforms, wordOfHex } from './jersey-styles.mjs'
//   styleUniforms(STYLES['arm-hem-stripes'], wordOfHex('#4D1979'), wordOfHex('#A3A9AC'))

export const word = (r, g, b) => (b << 10) | (g << 5) | r           // SNES 0bbbbbgggggrrrrr
export const levels = (w) => [w & 31, (w >> 5) & 31, (w >> 10) & 31]
export const wordOfHex = (h) => word(...[1, 3, 5].map((i) => Math.round((parseInt(h.slice(i, i + 2), 16) * 31) / 255)))

export const WHITE = word(31, 31, 30), WHITE_SHADING = word(24, 24, 23)   // the approved jersey whites (tools/jersey-white.mjs)

// The uniform's parts, by colour slot (team-editor.ts SNES_LABELS).
const SLOT = { sleeves: 3, pants: 4, socks: 5, shoulders: 6, stripe1: 8, stripe3: 9, stripe2: 10, shading: 11, jersey: 12, shoulderStripe: 13 }
// What a style leaves alone (blades, skates, skin, stick, shadow): the 2026-27 Los Angeles Kings'.
const GEAR = [[18, 31, 31], [27, 27, 27], [0, 0, 0], , , , , [24, 18, 16], , , , , , , [19, 14, 5], [9, 18, 22]]

const all = (parts, colour) => Object.fromEntries(parts.map((p) => [p, colour]))
const BODY = ['jersey', 'socks', 'sleeves', 'shoulders'], SHADED = ['shading', 'pants', 'shoulderStripe']

export const STYLES = {
  // From the 2026-27 Los Angeles Kings.
  'arm-hem-stripes': {
    name: 'Arm & Hem Stripes',
    dark: { ...all(BODY, 'primary'), ...all(SHADED, 'primaryShade'), stripe1: 'secondary', stripe2: 'white', stripe3: 'secondary' },
    light: { ...all(BODY, 'white'), ...all(SHADED, 'whiteShading'), pants: 'primaryShade', stripe1: 'primary', stripe2: 'secondary', stripe3: 'primary' },
  },
  'shoulders-with-stripes': {
    name: 'Shoulders with Stripes',
    dark: { ...all(BODY, 'primary'), ...all(SHADED, 'primaryShade'), shoulders: 'secondary', shoulderStripe: 'white', stripe1: 'secondary', stripe2: 'white', stripe3: 'secondary' },
    light: { ...all(BODY, 'white'), ...all(SHADED, 'whiteShading'), pants: 'primaryShade', shoulders: 'primary', shoulderStripe: 'secondary', stripe1: 'primary', stripe2: 'secondary', stripe3: 'primary' },
  },
  // The Montreal Canadiens' band across the chest: the sprite's shoulder stripe.
  'chest-stripe': {
    name: 'Chest Stripe',
    dark: { ...all(BODY, 'primary'), ...all(SHADED, 'primaryShade'), shoulderStripe: 'secondary', stripe1: 'secondary', stripe2: 'white', stripe3: 'secondary' },
    light: { ...all(BODY, 'white'), ...all(SHADED, 'whiteShading'), pants: 'primaryShade', shoulderStripe: 'primary', stripe1: 'primary', stripe2: 'secondary', stripe3: 'primary' },
  },
}

// The app's colour picker's cells (src/app/colour-picker.ts: keep the same): 8 colour families, each
// light to dark down and greyish to bright across; then a row of greys, black to white.
const HUES = [0, 24, 50, 125, 178, 220, 270, 322], SATS = [0.18, 0.3, 0.42, 0.54, 0.66, 0.78, 0.9, 1], LIGHTS = [0.88, 0.78, 0.66, 0.54, 0.43, 0.32, 0.22, 0.12]
const cellOf = (h, s, l) => {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return [f(0), f(8), f(4)].map((v) => Math.round(v * 31))
}
const CELLS = HUES.flatMap((h, f) => LIGHTS.flatMap((l, row) => SATS.map((s, col) => ({ f, row, col, rgb: cellOf(h, s, l) }))))
for (let i = 0; i < 16; i++) CELLS.push({ f: 'grey', row: 0, col: i, rgb: [0, 1, 2].map(() => Math.round((Math.round((i * 255) / 15) * 31) / 255)) })
const at = (f, row, col) => CELLS.find((c) => c.f === f && c.row === row && c.col === col)

// The shade of a colour: the cell below (darker) the one the picker rings for it, its nearest (Sean
// chose below over left, 2026-12-21); in the row of greys, the one to the left. From a panel's bottom
// row there is none below: 70% of the colour, about what the NCAA team looks' own shading is.
export function shadeOf(w) {
  const l = levels(w), d = (c) => c.rgb.reduce((a, v, i) => a + (v - l[i]) ** 2, 0)
  const near = CELLS.reduce((a, b) => (d(b) < d(a) ? b : a))
  const next = near.f === 'grey' ? at('grey', 0, near.col - 1) : at(near.f, near.row + 1, near.col)
  return word(...(next?.rgb ?? l.map((v) => Math.round(v * 0.7))))
}

export function styleUniforms(style, primary, secondary, shade = shadeOf(primary)) {
  // A school whose second colour is white gets the darker approved white for it, so its trim shows
  // against the white stripes and the light jersey (Sean 2026-12-21).
  if (Math.min(...levels(secondary)) >= 28) secondary = WHITE_SHADING
  const colour = { primary, secondary, primaryShade: shade, white: WHITE, whiteShading: WHITE_SHADING }
  return ['dark', 'light'].flatMap((u) => {
    const pal = GEAR.slice(); const out = Array.from({ length: 16 }, (_, i) => (pal[i] ? word(...pal[i]) : 0))
    for (const [part, c] of Object.entries(style[u])) out[SLOT[part]] = colour[c]
    return out
  })
}
