// Copies NOSE4Web's descriptions of the SNES hacks (the ABOUT table in its SnesHacksPage.tsx) into
// src/app/snes-hack-about.ts as plain text, for the franchise's Hacks page.
// Usage: tsx tools/extract-hack-about.ts
import fs from 'node:fs'
const src = fs.readFileSync(new URL('../../NOSE4Web Source/src/SnesHacksPage.tsx', import.meta.url), 'utf8')
const start = src.indexOf('const ABOUT: Record<SnesHack, ReactNode> = {')
let i = src.indexOf('{', start + 30), depth = 0, end = i
for (; end < src.length; end++) {
  const c = src[end]
  if (c === '"' || c === "'" || c === '`') { const q = c; end++; while (src[end] !== q) { if (src[end] === '\\') end++; end++ } continue }
  if (c === '{') depth++
  if (c === '}' && --depth === 0) break
}
let body = src.slice(i, end + 1)
// JSX fragments to strings: tags out, {' '} to a space, whitespace collapsed.
body = body.replace(/\(\s*<>([\s\S]*?)<\/>\s*\)/g, (_, jsx: string) =>
  JSON.stringify(jsx.replace(/\{' '\}/g, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()))
const about = new Function(`return (${body})`)() as Record<string, string>
const out = `// NOSE4Web's descriptions of the SNES hacks (SnesHacksPage.tsx, GPL-3.0-or-later), as plain text.
// Made by tools/extract-hack-about.ts: don't edit by hand.
export const SNES_HACK_ABOUT: Record<string, string> = ${JSON.stringify(about, null, 2)}\n`
fs.writeFileSync(new URL('../src/app/snes-hack-about.ts', import.meta.url), out)
console.log(Object.keys(about).length, 'descriptions')
