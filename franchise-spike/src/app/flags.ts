// Nationality flags (Sean's Flags folder, shrunk to 40 pixels high in public/flags, named by
// ISO 3166 code; England, Scotland, Wales and Northern Ireland as gb-eng and so on).
import { esc } from './views'

const CODES: Record<string, string> = {
  'united states': 'us', usa: 'us', 'united states of america': 'us', canada: 'ca', sweden: 'se', finland: 'fi',
  russia: 'ru', 'russian federation': 'ru', czechia: 'cz', 'czech republic': 'cz', slovakia: 'sk', switzerland: 'ch',
  germany: 'de', austria: 'at', latvia: 'lv', belarus: 'by', denmark: 'dk', norway: 'no', france: 'fr', slovenia: 'si',
  kazakhstan: 'kz', ukraine: 'ua', poland: 'pl', hungary: 'hu', italy: 'it', lithuania: 'lt', estonia: 'ee',
  croatia: 'hr', japan: 'jp', 'south korea': 'kr', korea: 'kr', 'north korea': 'kp', china: 'cn', netherlands: 'nl',
  belgium: 'be', 'great britain': 'gb', 'united kingdom': 'gb', england: 'gb-eng', scotland: 'gb-sct', wales: 'gb-wls',
  'northern ireland': 'gb-nir', ireland: 'ie', romania: 'ro', serbia: 'rs', bulgaria: 'bg', spain: 'es', israel: 'il',
  australia: 'au', 'new zealand': 'nz', 'south africa': 'za', mexico: 'mx', brazil: 'br', iceland: 'is', georgia: 'ge',
  armenia: 'am', azerbaijan: 'az', uzbekistan: 'uz', mongolia: 'mn', turkey: 'tr', turkiye: 'tr', greece: 'gr',
  portugal: 'pt', 'bosnia and herzegovina': 'ba', montenegro: 'me', 'north macedonia': 'mk', moldova: 'md',
  jamaica: 'jm', haiti: 'ht', nigeria: 'ng', ghana: 'gh', kenya: 'ke', taiwan: 'tw', 'chinese taipei': 'tw',
  'hong kong': 'hk', thailand: 'th', philippines: 'ph', vietnam: 'vn', india: 'in', iran: 'ir', luxembourg: 'lu',
  liechtenstein: 'li', monaco: 'mc', andorra: 'ad', 'puerto rico': 'pr', argentina: 'ar', chile: 'cl', colombia: 'co',
  venezuela: 've', peru: 'pe', cuba: 'cu', 'trinidad and tobago': 'tt', bahamas: 'bs', bermuda: 'bm', 'kyrgyzstan': 'kg',
}
export const flagCode = (nation?: string) => (nation ? CODES[nation.trim().toLowerCase()] : undefined)

// The flag, with the country's name on hover; the name itself where there's no flag for it.
export function flagHtml(nation?: string): string {
  if (!nation) return '-'
  const code = flagCode(nation)
  return code ? `<img class="flag" src="./flags/${code}.png" alt="${esc(nation)}" title="${esc(nation)}">` : esc(nation)
}
