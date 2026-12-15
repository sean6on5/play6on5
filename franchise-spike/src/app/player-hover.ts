// A player's photo and spider chart, shown while the mouse is over his name (anything marked with
// playerAttr: the leaders tables, the Lines page). One listener for the whole page.
import { openRom, type RomProject } from '../../../NOSE4Web Source/src/core/rom'
import { colorRgb, SNES_COLORS } from '../../../NOSE4Web Source/src/core/color'
import { snesPhotoPalette } from '../../../NOSE4Web Source/src/core/snesphotos'
import { overallRating } from '../../../NOSE4Web Source/src/core/rating'
import type { GameConfig } from '../../../NOSE4Web Source/src/core/games'
import { photoName } from '../snes-photos'
import { photoUniform, skillPhotoOf, skillPhotoPicture } from '../skill-photos'
import { homeHalf } from '../snes-matchup'
import { spiderFor } from './player-card'
import { teamSpider } from './team-spider'
import type { Franchise } from './franchise'
import { esc } from './views'
import { countryEdit } from './country-looks'
import { ALL_COUNTRIES } from '../franchise/wjc'

// The attribute that marks a player's name: his team's key and his name.
export const playerAttr = (team: string, name: string) => `data-player="${esc(team)}|${esc(name)}"`

let base: { rom: Uint8Array; p: RomProject } | null = null
let romOf: () => Uint8Array | null = () => null

// Draws a player's photo (SNES) in his team's photo colours, or null without one. `k`: his place
// on the team's roster.
export function photoDrawer(fr: Franchise, g: GameConfig, key: string, k: number): ((c: HTMLCanvasElement) => void) | null {
  const rom = romOf(), ref = fr.byKey.get(key)
  if (g.platform !== 'snes' || !rom || !ref) return null
  try {
    const team = fr.team(key), pl = team.players[k] as typeof team.players[number] & { photoName?: string; photo?: import('../../../NOSE4Web Source/src/core/graphics').Picture | 'default' }
    if (!pl) return null
    const goalies = (() => { for (let i = 3; i >= 0; i--) if (team.goalieNibbles[i]) return i + 1; return 0 })()
    if (base?.rom !== rom) base = { rom, p: openRom(rom) }
    const look = (team as { league?: { look?: number } }).league?.look ?? ref.index
    // The picture for his hand and best skill in his home or away uniform (Sean 2026-12-10, picked at random but the same each time), at the largest
    // whole size that fits the canvas's box (112 by 112 in the tip: three times the biggest picture, 37 pixels); a picture made in the Team editor in the team's
    // photo colours.
    const own = pl.photo && pl.photo !== 'default' ? pl.photo : null
    const skill = own ? null : skillPhotoOf(pl.attributes, k < goalies)
    const half = homeHalf(team.palette, fr.lightAtHome, fr.league.snesHomeHalf?.[ref.index])
    const palette = (own ? snesPhotoPalette(base.p, look) : (photoUniform(pl.name) === 0 ? team.palette.slice(half * 16, half * 16 + 16) : team.palette.slice((1 - half) * 16, (1 - half) * 16 + 16))).map((w) => colorRgb(w, SNES_COLORS))
    return (c) => {
      const pic = { picture: own ?? skillPhotoPicture(skill!, c.clientWidth || parseFloat(getComputedStyle(c).width) || 112) }
      c.width = pic.picture.width; c.height = pic.picture.height
      const ctx = c.getContext('2d')!, img = ctx.createImageData(c.width, c.height)
      pic.picture.pixels.forEach((v, i) => { const rgb = palette[v] ?? [0, 0, 0]; img.data.set([rgb[0], rgb[1], rgb[2], v === 0 ? 0 : 255], i * 4) })
      ctx.putImageData(img, 0, 0)
    }
  } catch { return null }
}

// A country's player's photo (SNES) in the country's colours: Sean's look for it, else the flag
// look, as its games use them (Sean 2026-12-15). `year`: the year the season starts.
async function countryPhotoDrawer(fr: Franchise, g: GameConfig, code: string, year: number, pl: { name: string; attributes: number[] }, goalie: boolean): Promise<((c: HTMLCanvasElement) => void) | null> {
  const rom = romOf()
  if (g.platform !== 'snes' || !rom) return null
  if (base?.rom !== rom) base = { rom, p: openRom(rom) }
  const slot = ALL_COUNTRIES.findIndex((c) => c.code === code) % base.p.teams.length
  const edit = await countryEdit(rom, base.p, Math.max(0, slot), code, fr.league.teams[0].palette, year)
  const pal = edit.palette
  if (!pal) return null
  const half = homeHalf(pal, fr.lightAtHome, edit.homeHalf)
  const palette = (photoUniform(pl.name) === 0 ? pal.slice(half * 16, half * 16 + 16) : pal.slice((1 - half) * 16, (1 - half) * 16 + 16)).map((w) => colorRgb(w, SNES_COLORS))
  const skill = skillPhotoOf(pl.attributes, goalie)
  return (c) => {
    const pic = skillPhotoPicture(skill, c.clientWidth || parseFloat(getComputedStyle(c).width) || 112)
    c.width = pic.width; c.height = pic.height
    const ctx = c.getContext('2d')!, img = ctx.createImageData(c.width, c.height)
    pic.pixels.forEach((v, i) => { const rgb = palette[v] ?? [0, 0, 0]; img.data.set([rgb[0], rgb[1], rgb[2], v === 0 ? 0 : 255], i * 4) })
    ctx.putImageData(img, 0, 0)
  }
}

// A country's player's photo: his club's (in its colours) when he plays in the league, else one in
// the country's colours (Sean 2026-12-15). For the hover card and the tournament recap.
export function countryPlayerPhoto(fr: Franchise, g: GameConfig, code: string, year: number, pl: { name: string; attributes: number[]; club?: string }, goalie: boolean): Promise<((c: HTMLCanvasElement) => void) | null> {
  const club = pl.club
  const ck = club && fr.byKey.has(club) ? fr.team(club).players.findIndex((p) => photoName(p.name) === photoName(pl.name)) : -1
  const own = club && ck >= 0 ? photoDrawer(fr, g, club, ck) : null
  return own ? Promise.resolve(own) : countryPhotoDrawer(fr, g, code, year, pl, goalie).catch(() => null)
}

export function installPlayerHover(f: () => Franchise | null, game: () => GameConfig | null, romBytes: () => Uint8Array | null) {
  romOf = romBytes
  const tip = document.createElement('div')
  tip.className = 'player-tip'
  tip.hidden = true
  document.body.appendChild(tip)
  let current: HTMLElement | null = null

  const show = (el: HTMLElement) => {
    const fr = f(), g = game()
    if (!fr || !g) return
    const [key, name] = (el.dataset.player ?? '').split('|')
    const ref = fr.byKey.get(key)
    // Not a club: a country at a tournament or the World Juniors (the Lines tab; Sean 2026-12-15).
    const has = (t?: { players: { name: string }[] }) => !!t?.players.some((p) => photoName(p.name) === photoName(name))
    const ev = ref ? undefined : fr.intlEvents().find((t) => has(fr.intlTeams.get(t.id)?.get(key)))
    const country = ref ? undefined : ev ? fr.intlTeams.get(ev.id)!.get(key) : has(fr.wjcTeams.get(key)) ? fr.wjcTeams.get(key) : undefined
    const countryYear = ev ? (ev.slot === 'mid' ? ev.year - 1 : ev.year) : (fr.save.wjc?.ends ?? new Date().getFullYear() + 1) - 1
    if (!ref && !country) return
    const team = (country ?? fr.team(key)) as ReturnType<Franchise['team']>
    const k = team.players.findIndex((p) => photoName(p.name) === photoName(name))
    if (k < 0) {
      // A prospect (NHL; trades page): his card without a photo.
      const pr = (fr.extra?.prospects[key] ?? []).find((p) => p.name === name) as { name: string; attributes: number[]; bio?: { position?: string; age?: number } } | undefined
      if (!pr) return
      const g2 = pr.bio?.position === 'G'
      tip.innerHTML = `<div class="tip-head"><div><div class="tip-name">${esc(pr.name)}</div>
        <div class="note">${esc(fr.name(key))} prospect - ${esc(pr.bio?.position ?? '')}${pr.bio?.age ? `, age ${pr.bio.age}` : ''}</div><div class="tip-ovr">${overallRating(pr.attributes, g2, g)}</div></div></div>
        ${spiderFor(pr.attributes, g2)}`
      tip.hidden = false
      place(el)
      return
    }
    const pl = team.players[k] as typeof team.players[number] & { photoName?: string; photo?: import('../../../NOSE4Web Source/src/core/graphics').Picture | 'default' }
    const goalies = (() => { for (let i = 3; i >= 0; i--) if (team.goalieNibbles[i]) return i + 1; return 0 })()
    const goalie = k < goalies
    const forwards = (team as unknown as { forwards: number }).forwards
    const pos = goalie ? 'Goalie' : k - goalies < forwards ? 'Forward' : 'Defence'
    // The photo (SNES), drawn in the team's photo colours.
    let photo = photoDrawer(fr, g, key, k)
    // A country's player: his club's photo in its colours when he plays in the league, else the
    // country's colours (Sean 2026-12-15).
    let later: Promise<((c: HTMLCanvasElement) => void) | null> | null = null
    if (country) later = countryPlayerPhoto(fr, g, key, countryYear, pl as { name: string; attributes: number[]; club?: string }, goalie)
    const canvas = photo || later ? '<canvas class="tip-photo"></canvas>' : ''
    const draw = photo ? () => photo!(tip.querySelector<HTMLCanvasElement>('.tip-photo')!) : null
    if (later) void later.then((d) => { const c = tip.querySelector<HTMLCanvasElement>('.tip-photo'); if (current === el && c) { if (d) d(c); else c.remove() } })
    tip.innerHTML = `<div class="tip-head">${canvas}<div><div class="tip-name">#${pl.jersey.toString(16).padStart(2, '0')} ${esc(pl.name)}</div>
      <div class="note">${esc(country ? String(country.names[0]) : fr.name(key))} - ${pos}</div><div class="tip-ovr">${overallRating(pl.attributes, goalie, g)}</div></div></div>
      ${spiderFor(pl.attributes, goalie)}`
    draw?.()
    tip.hidden = false
    place(el)
  }
  // A team: its banner, record and the team chart.
  const showTeam = (el: HTMLElement) => {
    const fr = f(), g = game()
    const key = el.dataset.team ?? ''
    if (!fr || !g || !fr.byKey.has(key)) return
    const row = fr.standings().find((r) => r.key === key)
    tip.innerHTML = `<div class="tip-team">${el.querySelector('img, .banner-text')?.outerHTML ?? ''}<div class="tip-name">${esc(fr.name(key))}</div>
      ${row && !fr.settingUp ? `<div class="note">${fr.recordText(row)}, ${row.pts} pts - ${esc(row.division)}</div>` : ''}</div>
      ${teamSpider(fr.team(key), g)}`
    tip.hidden = false
    place(el)
  }
  const place = (el: HTMLElement) => {
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight
    let x = r.right + 12, y = r.top + r.height / 2 - h / 2
    if (x + w > window.innerWidth - 8) x = r.left - w - 12
    if (x < 8) x = Math.min(window.innerWidth - w - 8, r.left)
    y = Math.max(8, Math.min(window.innerHeight - h - 8, y))
    if (x === r.left) y = r.bottom + 8 + h > window.innerHeight ? r.top - h - 8 : r.bottom + 8
    tip.style.left = `${x + window.scrollX}px`; tip.style.top = `${y + window.scrollY}px`
  }
  const hide = () => { tip.hidden = true; current = null }

  document.addEventListener('mouseover', (e) => {
    const target = e.target as HTMLElement
    const el = target.closest?.<HTMLElement>('[data-player]') ?? target.closest?.<HTMLElement>('[data-team]')
    if (el === current) return
    current = el
    if (!el) hide(); else if (el.dataset.player) show(el); else showTeam(el)
  })
  document.addEventListener('dragstart', hide, true)
  document.addEventListener('scroll', hide, true)
}
