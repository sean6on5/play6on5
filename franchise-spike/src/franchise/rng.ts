// A small seeded random number generator (mulberry32), so a schedule or a simulated game
// can be made again exactly from its seed.
export type Rng = () => number

export function makeRng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const randomSeed = () => (Math.random() * 2 ** 32) >>> 0

export function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Poisson-distributed count with mean `mean`.
export function poisson(mean: number, rng: Rng): number {
  const l = Math.exp(-mean)
  let k = 0, p = 1
  do { k++; p *= rng() } while (p > l)
  return k - 1
}

// An index picked with probability proportional to its weight.
export function pickWeighted(weights: number[], rng: Rng): number {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0)
  if (total <= 0) return Math.floor(rng() * weights.length)
  let r = rng() * total
  for (let i = 0; i < weights.length; i++) { r -= Math.max(0, weights[i]); if (r < 0) return i }
  return weights.length - 1
}
