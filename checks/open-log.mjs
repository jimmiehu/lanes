// What `doc-links.js` opened, read back from main's open log — and that it
// opened nothing else. Run after it by checks/run.mjs (manifest.json `after`):
//
//   node checks/open-log.mjs <LANES_OPEN_LOG file> <vault>
//
// Each click in that check is a line here, in its order: a document in its own
// app, the folder in the Finder, a file in the vault whose name has spaces, a
// markdown file outside the vault, a vault path from the reply's prose. The
// link to a file that is not there is no line at all.
import { readFileSync, rmSync } from 'node:fs'

const [file, vault] = process.argv.slice(2)
if (!file || !vault) {
  console.error('usage: node checks/open-log.mjs <open log> <vault>')
  process.exit(2)
}
const LETTER = 'Kündigung Gartenparzelle 12 2026-12-02'
const outside = `${vault}-outside`
const want = [
  ['open', `${outside}/Verein/${LETTER}.pdf`],
  ['open', `${outside}/Verein/${LETTER}.docx`],
  ['open', `${outside}/Verein`],
  ['open', `${vault}/files/Expense form (1).xlsx`],
  ['open', `${outside}/bed plan.md`],
  ['open', `${vault}/notes/sheet.xlsx`]
]
const got = readFileSync(file, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => l.split('\t'))
let failed = 0
want.forEach(([how, path], i) => {
  const [h, p] = got[i] ?? []
  const ok = h === how && p?.normalize('NFC') === path.normalize('NFC')
  if (!ok) failed++
  console.log(`${ok ? '  ✓' : '  ✗'} ${how} ${path}${ok ? '' : `\n      got: ${h ?? '-'} ${p ?? '-'}`}`)
})
if (got.length !== want.length) {
  failed++
  console.log(`  ✗ ${want.length} opened, and nothing else: ${got.length} lines`)
}
rmSync(file, { force: true })
console.log(failed ? `\n${failed} failed` : '\neverything clicked opened where it is, and nothing else did')
process.exit(failed ? 1 : 0)
