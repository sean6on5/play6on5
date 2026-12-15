// Team banners drawn the way NOSE4Web's Banner Lettering draws them (Team page, Logos and Banners):
// the team's location in NHL 94's banner lettering, over its two menu banner colours.
import { openBaseRom } from '../matchup-rom'
import { snesBlockColours } from '../../../NOSE4Web Source/src/core/snesblockcolours'
import { snesBlockPicture } from '../../../NOSE4Web Source/src/core/snesblockpicture'
import { SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'
import { openRom, type RomProject } from '../../../NOSE4Web Source/src/core/rom'
import { letterBanner, measureLettering } from '../../../NOSE4Web Source/src/core/lettering'
import { bannerPalette, menuPalette, withBannerColors } from '../../../NOSE4Web Source/src/core/graphics'
import { colorRgb } from '../../../NOSE4Web Source/src/core/color'
import type { League } from '../league-data'

// A menu banner's lettering and frame are colour 5 (white) and its outline colour 6 (black) in the
// original game. Some mod ROMs keep other colours (or none) there, as the NHL 2026 mod does, so the
// hub always draws them in the original game's white and black.
export const BANNER_WHITE = 0x0eee, BANNER_BLACK = 0x0000
export const withBannerInk = (palette: number[]) => palette.map((w, i) => (i === 5 ? BANNER_WHITE : i === 6 ? BANNER_BLACK : w))

// Stripes for a team the league file gives no banner colours: grey over black.
const NO_COLOURS = Array.from({ length: 32 }, (_, i) => (i % 16 === 1 ? 0x0888 : 0))

export class BannerMaker {
  private project: RomProject
  private cache = new Map<number, string>()

  constructor(romBytes: Uint8Array, private league: League) {
    // Each team's stripe colours are the league file's (menuPalettes, by team number, as NOSE4Web
    // saves them). A league file without them (NOSE4Web only saves colours someone edited) gets
    // the ROM's own colours for that team number, and grey past the ROM's teams.
    const p = openBaseRom(romBytes)
    this.project = { ...p, graphics: { ...p.graphics, menuPalettes: { ...p.graphics.menuPalettes, ...league.menuPalettes } } }
  }

  // A PNG data URL of team `index`'s menu banner, or '' if it can't be drawn.
  url(index: number): string {
    let url = this.cache.get(index)
    if (url !== undefined) return url
    url = ''
    try {
      const team = this.league.teams[index]
      // Colours come from the league file. A team the file has none for is drawn in grey and black.
      let p = this.league.menuPalettes[index] || index < this.project.teams.length ? this.project
        : { ...this.project, graphics: { ...this.project.graphics, menuPalettes: { ...this.project.graphics.menuPalettes, [index]: NO_COLOURS } } }
      // Stripe colours chosen in the Team editor.
      const edited = this.league.bannerColours?.[index]
      if (edited) p = { ...p, graphics: { ...p.graphics, menuPalettes: { ...p.graphics.menuPalettes, [index]: withBannerColors(menuPalette(p, index), edited) } } }
      const colours = index
      const names = [this.league.bannerText?.[index] ?? '', team.names[0], team.names[1], team.names[team.names.length - 1]].filter(Boolean)
      const text = names.find((n) => { const m = measureLettering(n); return m.text && m.tooWide <= 0 }) ?? names[0]
      const pic = letterBanner(p, 'menu', colours, text)
      const palette = withBannerInk(bannerPalette(p, 'menu', colours))
      const canvas = document.createElement('canvas')
      canvas.width = pic.width; canvas.height = pic.height
      const ctx = canvas.getContext('2d')!
      const img = ctx.createImageData(pic.width, pic.height)
      pic.pixels.forEach((c, i) => {
        const [r, g, b] = colorRgb(palette[c] ?? 0)
        img.data.set([r, g, b, c === 0 ? 0 : 255], i * 4)
      })
      ctx.putImageData(img, 0, 0)
      url = canvas.toDataURL('image/png')
    } catch { /* no banner: the caller draws a stand-in */ }
    this.cache.set(index, url)
    return url
  }
}


// SNES team banners, drawn as the game draws them on its menus: the team's banner name (placeName)
// in the game's block letters, on a block of the team's colours (snesblockpicture.ts). The colours
// are the Team editor's, or the base ROM's for the place whose look the team has (league.look).
export class SnesBannerMaker {
  private project: RomProject
  private cache = new Map<number, string>()

  constructor(private romBytes: Uint8Array, private league: League) {
    this.project = openRom(romBytes)
  }

  url(index: number): string {
    let url = this.cache.get(index)
    if (url !== undefined) return url
    url = ''
    try {
      const team = this.league.teams[index] as League['teams'][number] & { league?: { look?: number } }
      const slot = team.league?.look ?? index
      const edited = this.league.bannerColours?.[index]
      const colours = edited?.length === 16 ? edited : snesBlockColours(this.project, slot)
      const made = colours && snesBlockPicture(this.romBytes, colours, team.placeName ?? team.names[0] ?? '')
      if (made) {
        const { picture: pic, palette } = made
        const canvas = document.createElement('canvas')
        canvas.width = pic.width; canvas.height = pic.height
        const g = canvas.getContext('2d')!
        const img = g.createImageData(pic.width, pic.height)
        const rgb = palette.map((w) => colorRgb(w, SNES_COLORS))
        pic.pixels.forEach((c, i) => { const v = rgb[c] ?? [0, 0, 0]; img.data.set([v[0], v[1], v[2], c === 0 ? 0 : 255], i * 4) })
        g.putImageData(img, 0, 0)
        url = canvas.toDataURL()
      }
    } catch { /* drawn as text instead */ }
    this.cache.set(index, url)
    return url
  }
}
