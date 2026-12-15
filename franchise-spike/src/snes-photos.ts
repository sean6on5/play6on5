// Player photos for a game's two teams. The SNES ROM keeps a photo for each roster place of each
// team place (snesphotos.ts: 26 a team), not for each player, so a league roster written into a
// team place would show that place's old photos on whoever now stands in each spot. Instead each
// player gets the photo the base ROM has for him by name, wherever he played in the ROM (drawn in
// his new team's colours, as every photo is); a player the ROM has no photo for gets one of its
// stand-ins (the pictures many places share, which the ROM gives to places with no player).
import type { RomProject } from '../../NOSE4Web Source/src/core/rom'
import { snesPhotoPalette, snesPhotoRow, snesPhotosSupported, snesTeamPhotos, withSnesPhoto, withSnesPhotoPalette, withSnesPhotoPointed, withSnesPhotoRow, SNES_PHOTO_SLOTS } from '../../NOSE4Web Source/src/core/snesphotos'
import { colorRgb, SNES_COLORS } from '../../NOSE4Web Source/src/core/color'
import { PHOTO_SIZE } from '../../NOSE4Web Source/src/core/photos'
import { skillPhotoOf, skillPhotoPicture } from './skill-photos'
import type { Picture } from '../../NOSE4Web Source/src/core/graphics'

interface PhotoIndex {
  byName: Map<string, Uint8Array>                 // player name -> photo address (3 bytes), any place
  byPlace: Map<number, Map<string, Uint8Array>>   // team place -> its players' photos by name
  standIns: Uint8Array[]                          // the most shared pictures, most shared first
  where: Map<string, { place: number; slot: number }>   // where each player's photo is (first found)
  standInAt: { place: number; slot: number }[]          // where each stand-in is
  goalieStandIn: Uint8Array | null                      // the game's default goalie picture, if the ROM has it
  goalieStandInPicture: Picture | null
}

// The game's default goalie picture (a masked goalie, crouched): in McMarkis's SA-1 builds every
// team's backup goalie shows it; the 2026 builds still have it, at the same place, but nothing points
// at it. Used where the ROM has it there, as its pixels' fingerprint (FNV-1a) shows.
const GOALIE_DEFAULT_AT = Uint8Array.from([0x4e, 0xc6, 0x99])
const GOALIE_DEFAULT_FNV = 0x8d6adfb2
const fnv = (px: Uint8Array) => { let h = 0x811c9dc5; for (const v of px) { h ^= v; h = Math.imul(h, 0x01000193) >>> 0 } return h }
const cache = new WeakMap<Uint8Array, PhotoIndex | null>()
// More places than this showing one picture make it a stand-in (NOSE4Web's rule).
const STAND_IN_USES = 8

export const photoName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '')

// The base ROM's photos by player, read once per ROM. `p` must be the base ROM as opened (its own teams).
export function snesPhotoIndex(p: RomProject): PhotoIndex | null {
  if (cache.has(p.bytes)) return cache.get(p.bytes)!
  let index: PhotoIndex | null = null
  if (snesPhotosSupported(p)) {
    const byName = new Map<string, Uint8Array>(), byPlace = new Map<number, Map<string, Uint8Array>>()
    const where = new Map<string, { place: number; slot: number }>()
    const uses = new Map<string, { at: Uint8Array; n: number; place: number; slot: number }>()
    p.teams.forEach((t, place) => {
      const row = snesPhotoRow(p, place), mine = new Map<string, Uint8Array>()
      row.forEach((at, slot) => {
        const k = Array.from(at).join(',')
        const u = uses.get(k) ?? { at, n: 0, place, slot }; u.n++; uses.set(k, u)
        const player = t.players[slot]
        if (player) {
          const name = photoName(player.name); mine.set(name, at)
          if (!byName.has(name)) { byName.set(name, at); where.set(name, { place, slot }) }
        }
      })
      byPlace.set(place, mine)
    })
    const shared = [...uses.values()].filter((u) => u.n >= STAND_IN_USES).sort((a, b) => b.n - a.n)
    // The goalie picture, read by pointing a copy of the first place's row at it.
    let goalieStandIn: Uint8Array | null = null, goalieStandInPicture: Picture | null = null
    try {
      const row = snesPhotoRow(p, 0); row[0] = GOALIE_DEFAULT_AT
      const pic = snesTeamPhotos(withSnesPhotoRow(p, 0, row), 0)[0].picture
      if (fnv(pic.pixels) === GOALIE_DEFAULT_FNV) { goalieStandIn = GOALIE_DEFAULT_AT; goalieStandInPicture = pic }
    } catch { /* not in this ROM */ }
    // A goalie picture shared by places is no skater's stand-in.
    const skaters = shared.filter((u) => !goalieStandIn || Array.from(u.at).join() !== Array.from(goalieStandIn).join())
    index = { byName, byPlace, standIns: skaters.map((u) => u.at), where, standInAt: skaters.map((u) => ({ place: u.place, slot: u.slot })), goalieStandIn, goalieStandInPicture }
  }
  cache.set(p.bytes, index)
  return index
}

// Team place `place` with each of `players` given his own photo (from his own look place first,
// else wherever the ROM has him), or a stand-in. How many had their own is returned too.
type PhotoPlayer = { name: string; photoName?: string; photo?: Picture | 'default' }
export function withPlayerPhotos(p: RomProject, index: PhotoIndex, place: number, look: number, players: PhotoPlayer[], goalies = 0): { project: RomProject; own: number } {
  const row = snesPhotoRow(p, place)
  let own = 0
  // Goalies get the goalie picture, skaters the skater ones.
  const standIn = (slot: number) => {
    if (slot < goalies && index.goalieStandIn) row[slot] = index.goalieStandIn
    else if (index.standIns.length) row[slot] = index.standIns[slot % index.standIns.length]
  }
  players.slice(0, SNES_PHOTO_SLOTS).forEach((pl, slot) => {
    if (pl.photo === 'default') return standIn(slot)
    const name = photoName(pl.photoName ?? pl.name)   // a renamed player keeps his photo
    const at = index.byPlace.get(look)?.get(name) ?? index.byName.get(name)
    if (at) { row[slot] = at; own++ } else standIn(slot)
  })
  let out = withSnesPhotoRow(p, place, row)
  // Photos made in the Team editor, packed into the ROM's free space.
  players.slice(0, SNES_PHOTO_SLOTS).forEach((pl, slot) => {
    if (pl.photo && pl.photo !== 'default') { out = withSnesPhoto(out, place, slot, pl.photo); own++ }
  })
  return { project: out, own }
}

// The picture a player shows (his own, by name, or a stand-in), from the base ROM, in colour
// numbers of the team photo colours it is drawn with. null if the ROM has no photos.
const decoded = new WeakMap<RomProject, Map<number, Picture[]>>()
export function snesPlayerPicture(base: RomProject, index: PhotoIndex, pl: PhotoPlayer, slot: number, goalie = false): { picture: Picture; own: boolean } | null {
  const cache = decoded.get(base) ?? new Map<number, Picture[]>(); decoded.set(base, cache)
  const at = (w: { place: number; slot: number }) => {
    let row = cache.get(w.place)
    if (!row) { row = snesTeamPhotos(base, w.place).map((x) => x.picture); cache.set(w.place, row) }
    return row[w.slot]
  }
  if (pl.photo && pl.photo !== 'default') return { picture: pl.photo, own: true }
  const w = pl.photo === 'default' ? undefined : index.where.get(photoName(pl.photoName ?? pl.name))
  if (w) return { picture: at(w), own: true }
  if (goalie && index.goalieStandInPicture) return { picture: index.goalieStandInPicture, own: false }
  const s = index.standInAt[slot % Math.max(1, index.standInAt.length)]
  return s ? { picture: at(s), own: false } : null
}

// Team place `place`'s photos as the skill photos (Sean 2026-12-10: every player, his own headshot
// or not): its photo colours become the uniform it wears in this game (`uniform`, 16 colours), and
// each player's place shows the picture for his hand and best skill, at its own size, centred in the
// 48 by 48 photo. A picture made in the Team editor stays, its colours matched from the photo
// colours it was made in (`madeIn`) to the uniform's. `written`: pictures already in the ROM this
// game, by key, so each is packed once and the places that show it point at it.
type SkillPhotoPlayer = { attributes: number[]; photo?: Picture | 'default' }
export function withSkillPhotos(p: RomProject, place: number, players: SkillPhotoPlayer[], goalies: number, uniform: number[], madeIn: number[], written: Map<string, Uint8Array>): RomProject {
  let out = withSnesPhotoPalette(p, place, uniform)
  const to = uniform.map((w) => colorRgb(w, SNES_COLORS)), from = madeIn.map((w) => colorRgb(w, SNES_COLORS))
  const near = from.map((c, i) => i === 0 ? 0 : 1 + to.slice(1).reduce((b, d, j, all) => (dist(c, d) < dist(c, all[b]) ? j : b), 0))
  players.slice(0, SNES_PHOTO_SLOTS).forEach((pl, slot) => {
    if (pl.photo && pl.photo !== 'default') {
      const own = pl.photo
      out = withSnesPhoto(out, place, slot, { width: PHOTO_SIZE, height: PHOTO_SIZE, pixels: own.pixels.map((v) => near[v] ?? 0) })
      return
    }
    const photo = skillPhotoOf(pl.attributes, slot < goalies)
    const at = written.get(photo.key)
    if (at) { out = withSnesPhotoPointed(out, place, slot, at); return }
    out = withSnesPhoto(out, place, slot, skillPhotoPicture(photo, PHOTO_SIZE))
    written.set(photo.key, snesPhotoRow(out, place)[slot])
  })
  return out
}
const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
export { snesPhotoPalette }
