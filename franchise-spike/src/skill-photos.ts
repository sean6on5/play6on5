// Player photos picked by hand and best skill (Sean 2026-12-10). Every player's photo, on the player
// card, the hover tip and in the game, is one of the game's action pictures ("Photos for Hockey
// Cards", made into skill-photos-data.ts): the one for his best skill, mirrored for a right-handed
// shot or a goalie who catches right, drawn in his team's uniform colours (each picture's colour
// numbers are the uniform's 16 slots, 0 see-through). In a box it is drawn at the largest whole
// number of times its size that fits, centred, so every pixel stays square and the same size.
import type { Picture } from '../../NOSE4Web Source/src/core/graphics'
import { SKILL_PHOTO_DATA } from './skill-photos-data'

// Skater attributes: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 ShP 6 Chk 7 H/F 8 StH 9 ShA 10 End 11 Rgh 12 Pas 13 Agr.
// Goalie attributes: 0 Wgt 1 Agl 2 Spd 3 OfA 4 DfA 5 PkC 6 - 7 GlH 8 - 9 - 10 StR 11 StL 12 GvR 13 GvL.
// Each picture's score (0 to 1), in the order ties go. Awareness picks no skater picture.
const SKATER: [string, (a: number[]) => number][] = [
  ['Shooting', (a) => (a[9] + a[5]) / 12],
  ['Passing', (a) => a[12] / 6],
  ['Finesse', (a) => a[8] / 6],
  ['Skating', (a) => (a[2] + a[1]) / 12],
  ['Physical', (a) => (a[6] / 6 + (a[7] >> 1) / 7 + a[10] / 6) / 3],
]
const GOALIE: [string, (a: number[]) => number][] = [
  ['Blocker Side', (a) => (a[10] + a[11]) / 12],
  ['Glove Side', (a) => (a[12] + a[13]) / 12],
  ['Mobility', (a) => (a[2] + a[1]) / 12],
  ['Awareness', (a) => (a[3] + a[4] + a[5]) / 18],
]
const cap = (v: number) => Math.min(6, v)

export interface SkillPhoto {
  skill: string        // the picture: the player's best skill
  right: boolean       // mirrored (shoots or catches right)
  key: string          // the picture as drawn: skill and side
}

// Which picture a player gets, from his ratings.
export function skillPhotoOf(attributes: number[], goalie: boolean): SkillPhoto {
  const a = attributes.map((v, i) => (i === 7 ? v : cap(v)))
  const list = goalie ? GOALIE : SKATER
  let best = list[0][0], top = -1
  for (const [name, score] of list) { const s = score(a); if (s > top + 1e-9) { top = s; best = name } }
  const right = goalie ? attributes[7] === 1 : (attributes[7] & 1) === 1
  return { skill: best, right, key: `${goalie ? 'G' : 'S'}:${best}:${right ? 'R' : 'L'}` }
}

const decoded = new Map<string, Picture>()
const raw = (goalie: boolean, skill: string): Picture | null => {
  const k = `${goalie}:${skill}`
  if (!decoded.has(k)) {
    const d = SKILL_PHOTO_DATA[goalie ? 'goalie' : 'skater'][skill]
    if (!d) return null
    decoded.set(k, { width: d.width, height: d.height, pixels: Uint8Array.from(atob(d.pixels), (c) => c.charCodeAt(0)) })
  }
  return decoded.get(k)!
}

// The picture in a `box` by `box` square: the largest whole number of times its size that fits
// (at least once), centred, mirrored for the right side. Colour numbers are the uniform's slots.
const boxed = new Map<string, Picture>()
export function skillPhotoPicture(photo: SkillPhoto, box: number): Picture {
  const k = `${photo.key}:${box}`
  const done = boxed.get(k)
  if (done) return done
  const src = raw(photo.key.startsWith('G'), photo.skill)!
  const n = Math.max(1, Math.floor(box / Math.max(src.width, src.height)))
  const w = src.width * n, h = src.height * n
  const ox = Math.floor((box - w) / 2), oy = Math.floor((box - h) / 2)
  const pixels = new Uint8Array(box * box)
  for (let y = 0; y < h; y++) {
    const ty = oy + y
    if (ty < 0 || ty >= box) continue
    for (let x = 0; x < w; x++) {
      const tx = ox + x
      if (tx < 0 || tx >= box) continue
      const sx = Math.floor(x / n), sy = Math.floor(y / n)
      pixels[ty * box + tx] = src.pixels[sy * src.width + (photo.right ? src.width - 1 - sx : sx)]
    }
  }
  const pic = { width: box, height: box, pixels }
  boxed.set(k, pic)
  return pic
}

// Which uniform a player's photo shows (Sean 2026-12-10: home or away at random), the same every
// time for the same player: from his name. 0 home, 1 away.
export function photoUniform(name: string): 0 | 1 {
  let h = 0x811c9dc5
  for (const ch of name) { h ^= ch.codePointAt(0)!; h = Math.imul(h, 0x01000193) >>> 0 }
  return ((h >>> 7) & 1) as 0 | 1
}

// A uniform's 16 colours: half `half` (0 the first 16, 1 the last 16) of a team's palette.
export const uniformColours = (palette: number[], half: 0 | 1) => palette.slice(half * 16, half * 16 + 16)
