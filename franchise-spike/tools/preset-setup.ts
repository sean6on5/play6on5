// A prepared season's default set-up from an exported league set-up (.nhl94league):
//   tsx tools/preset-setup.ts <file.nhl94league> <preset id>
// Writes public/presets/<id>/setup.nhl94setup: the set-up alone (its league files must be the
// preset's own, which it checks), gzipped. Set `setup: true` on the preset in src/app/presets.ts.
import fs from 'node:fs'
import zlib from 'node:zlib'
import { readSetupFile, SETUP_FILE_MARK } from '../src/app/league-setup-file'
import { encodeJson } from '../src/app/saves'
const [file, id] = process.argv.slice(2)
if (!file || !id) { console.error('usage: tsx tools/preset-setup.ts <file.nhl94league> <preset id>'); process.exit(1) }
const dir = `public/presets/${id}`
const s = await readSetupFile(new Uint8Array(fs.readFileSync(file)))
const same = (bytes: Uint8Array | undefined, name: string) => !bytes || (fs.existsSync(`${dir}/${name}`) && Buffer.compare(Buffer.from(bytes), fs.readFileSync(`${dir}/${name}`)) === 0)
if (!same(s.files.league.bytes, 'league.json') || !same(s.files.structure.bytes, 'league_structure.json') || !same(s.files.schedule?.bytes, 'schedule.json')) {
  console.error(`${file}: its league files aren't ${id}'s own.`); process.exit(1)
}
const out = { file: SETUP_FILE_MARK, version: 1, name: s.name, made: s.made, platform: s.platform, leagueName: s.leagueName, setup: s.setup }
const gz = zlib.gzipSync(encodeJson(out), { level: 9 })
fs.writeFileSync(`${dir}/setup.nhl94setup`, gz)
console.log(`${dir}/setup.nhl94setup: "${s.name}", ${Object.keys(s.setup.teamEdits ?? {}).length} teams edited, ${(gz.length / 1024).toFixed(0)} KB`)
