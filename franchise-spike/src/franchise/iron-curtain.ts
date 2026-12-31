// The Iron Curtain (Sean 2026-12-31): players from the Soviet Union and its bloc can't sign with an NHL
// team for a season before 1989-90, when the first group was let go (Makarov, Larionov, Fetisov...).
// Teams may still draft them and hold their rights.
// Not held back: anyone playing outside the bloc or who has played in the NHL, and those who really came
// earlier (defectors, and veterans Czechoslovakia let leave), from their first season on an NHL roster in
// this app's season files.
// East Germany isn't covered: the season files only say Germany.
export const CURTAIN_LIFTS = 1989
const BLOC = new Set(['Russia', 'Soviet Union', 'USSR', 'Ukraine', 'Belarus', 'Latvia', 'Lithuania', 'Estonia', 'Kazakhstan', 'Georgia', 'Armenia', 'Azerbaijan', 'Uzbekistan', 'Moldova', 'Turkmenistan', 'Kyrgyzstan', 'Tajikistan',
  'Czechia', 'Czech Republic', 'Czechoslovakia', 'Slovakia', 'Poland', 'Hungary', 'Romania', 'Bulgaria', 'East Germany'])
const CAME: Record<string, number> = {
  "Mike Buckna": 1940,
  "Vaclav Nedomansky": 1978,
  "Jiri Crha": 1979,
  "Vitezslav Duris": 1980, "Peter Stastny": 1980, "Anton Stastny": 1980,
  "Ivan Hlinka": 1981, "Jiri Bubla": 1981, "Marian Stastny": 1981, "Miroslav Frycer": 1981,
  "Peter Ihnacak": 1982, "Miroslav Dvorak": 1982, "Jaroslav Pouzar": 1982,
  "Jan Ludvig": 1983,
  "Petr Svoboda": 1984, "Frantisek Cernik": 1984,
  "Miroslav Ihnacak": 1985, "Petr Klima": 1985,
  "Frank Musil": 1986, "Michal Pivonka": 1986,
  "Jiri Hrdina": 1987,
  "Igor Liba": 1988, "Miloslav Horava": 1988, "Dusan Pasek": 1988, "Sergei Priakin": 1988, "David Volek": 1988,
}
interface Who { name: string; bio?: unknown }
// Whether he can't sign for the season starting in `year`.
export function behindCurtain(p: Who, year: number): boolean {
  const b = (p.bio ?? {}) as { nationality?: string; league?: string | null; nhlCareer?: { gp?: number } }
  if (year >= CURTAIN_LIFTS || !BLOC.has(b.nationality ?? '')) return false
  if ((b.league && b.league !== 'Eur') || (b.nhlCareer?.gp ?? 0) > 0) return false
  return !(CAME[p.name] <= year)
}
export const curtainWhy = (name: string) => `${name} is behind the Iron Curtain: Soviet-bloc players can't sign before ${CURTAIN_LIFTS}-${String(CURTAIN_LIFTS + 1).slice(2)}.`
