// States and provinces: birthplace codes (FHM's birthState, e.g. 'BC', 'MN') to the names teams' regions
// use (cap.ts TEAM_MARKETS), and which border which (Sean 2026-12-04: a player who wants to play near
// home takes the full home bonus in his own state or province, half in a neighbouring one).
export const REGION_NAMES: Record<string, string> = {
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador', NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island', QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
}

// What borders each region with an NHL team, past or present (land borders, the US-Canada border included).
const BORDERS: Record<string, string[]> = {
  Alberta: ['British Columbia', 'Saskatchewan', 'Northwest Territories', 'Montana'],
  Arizona: ['California', 'Nevada', 'Utah', 'New Mexico', 'Colorado'],
  'British Columbia': ['Alberta', 'Yukon', 'Northwest Territories', 'Washington', 'Idaho', 'Montana', 'Alaska'],
  California: ['Oregon', 'Nevada', 'Arizona'],
  Colorado: ['Wyoming', 'Nebraska', 'Kansas', 'Oklahoma', 'New Mexico', 'Arizona', 'Utah'],
  Connecticut: ['New York', 'Massachusetts', 'Rhode Island'],
  'District of Columbia': ['Maryland', 'Virginia'],
  Florida: ['Georgia', 'Alabama'],
  Georgia: ['Florida', 'Alabama', 'Tennessee', 'North Carolina', 'South Carolina'],
  Illinois: ['Wisconsin', 'Indiana', 'Kentucky', 'Missouri', 'Iowa'],
  Manitoba: ['Saskatchewan', 'Ontario', 'Nunavut', 'North Dakota', 'Minnesota'],
  Massachusetts: ['Rhode Island', 'Connecticut', 'New York', 'Vermont', 'New Hampshire'],
  Michigan: ['Ohio', 'Indiana', 'Wisconsin', 'Ontario'],
  Minnesota: ['North Dakota', 'South Dakota', 'Iowa', 'Wisconsin', 'Manitoba', 'Ontario'],
  Missouri: ['Iowa', 'Illinois', 'Kentucky', 'Tennessee', 'Arkansas', 'Oklahoma', 'Kansas', 'Nebraska'],
  Nevada: ['California', 'Oregon', 'Idaho', 'Utah', 'Arizona'],
  'New Jersey': ['New York', 'Pennsylvania', 'Delaware'],
  'New York': ['New Jersey', 'Pennsylvania', 'Connecticut', 'Massachusetts', 'Vermont', 'Ontario', 'Quebec'],
  'North Carolina': ['Virginia', 'Tennessee', 'Georgia', 'South Carolina'],
  Ohio: ['Michigan', 'Indiana', 'Kentucky', 'West Virginia', 'Pennsylvania'],
  Ontario: ['Manitoba', 'Quebec', 'Minnesota', 'Michigan', 'New York'],
  Pennsylvania: ['New York', 'New Jersey', 'Delaware', 'Maryland', 'West Virginia', 'Ohio'],
  Quebec: ['Ontario', 'New Brunswick', 'Newfoundland and Labrador', 'New York', 'Vermont', 'New Hampshire', 'Maine'],
  Tennessee: ['Kentucky', 'Virginia', 'North Carolina', 'Georgia', 'Alabama', 'Mississippi', 'Arkansas', 'Missouri'],
  Texas: ['New Mexico', 'Oklahoma', 'Arkansas', 'Louisiana'],
  Utah: ['Idaho', 'Wyoming', 'Colorado', 'Arizona', 'Nevada'],
  Washington: ['Oregon', 'Idaho', 'British Columbia'],
}

// 'home' (same state or province), 'near' (a bordering one) or 'away'.
export function nearHome(birthState: string | undefined, teamRegion: string | undefined): 'home' | 'near' | 'away' {
  const b = REGION_NAMES[String(birthState ?? '').toUpperCase()] ?? birthState
  if (!b || !teamRegion) return 'away'
  if (b === teamRegion) return 'home'
  return BORDERS[teamRegion]?.includes(b) ? 'near' : 'away'
}
