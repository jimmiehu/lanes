// THE PHONE RULES REACH EVERY THREAD WITHOUT A PASTE.
//
// How to write a phone version of a page (docs/mobile-pages.md) changes with
// the iPhone app, and a copy pasted into a thread went stale the day it
// changed. So Lanes ships it (electron-builder.yml, `guides/`) and writes it
// into the folder's `.lanes/mobile-pages.md` at every launch
// (src/main/guides.ts, called from index.ts), and every thread is told to read
// it there (`PAGES_PROMPT`, held by checks/session-prompt.mjs).
//
// Holds that the guide is written whole, with the line that says Lanes writes
// it; that a launch that brings nothing new leaves the file untouched; that a
// copy someone changed is put back; that a `.lanes` that is a link out of the
// vault, or a file, writes nothing; that a guide that is a link is replaced,
// never written through; that a guide missing from a build costs only that
// guide; that the bundle ships the file and the launch places it; and that the
// words every thread gets name it.
//
// Runs main's own `guides.ts`, bundled for node with a stand-in `app` that is
// a checkout, against folders under a temporary directory. Writes nothing
// outside it.
//
//   node checks/guides.mjs
import { build } from 'esbuild'
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-guides-')))

await build({
  stdin: {
    contents: [
      "export * from './src/main/guides.ts'",
      "export { setVault } from './src/main/config.ts'",
      "export { PAGES_PROMPT } from './src/shared/artifacts.ts'"
    ].join('\n'),
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'guides.mjs'),
  logLevel: 'error',
  plugins: [
    {
      // A checkout, not the packaged app: the guides are read from its docs/.
      name: 'electron-stand-in',
      setup(b) {
        b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
        b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
          contents: `export const app = { isPackaged: false, getAppPath: () => ${JSON.stringify(root)}, getPath: () => ${JSON.stringify(work)} }`,
          loader: 'js'
        }))
      }
    }
  ]
})
const { placeGuides, setVault, GUIDES, GUIDES_DIR, GUIDE_HEAD, PAGES_PROMPT } = await import(pathToFileURL(join(work, 'guides.mjs')).href)

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}
const read = (p) => readFile(p, 'utf8').catch(() => null)
const settle = (ms) => new Promise((r) => setTimeout(r, ms))

const SPEC = await readFile(join(root, 'docs', 'mobile-pages.md'), 'utf8')
const WANT = GUIDE_HEAD + SPEC

/* ---------- what ships, and where it goes ---------- */

ok('there is one guide, the phone rules', GUIDES.map((g) => g.name), ['mobile-pages.md'])
ok('it goes in .lanes', GUIDES_DIR, '.lanes')
ok('the head says Lanes writes it and changes are lost', /Lanes writes this file/.test(GUIDE_HEAD) && /Changes made here are lost/.test(GUIDE_HEAD), true)
ok('the head is a comment, so the guide still reads as the spec', GUIDE_HEAD.trimEnd().startsWith('<!--') && GUIDE_HEAD.trimEnd().endsWith('-->'), true)
{
  const yml = await readFile(join(root, 'electron-builder.yml'), 'utf8')
  ok('the bundle ships docs/mobile-pages.md as guides/mobile-pages.md', /- from: docs\/mobile-pages\.md\n\s+to: guides\/mobile-pages\.md/.test(yml), true)
  const index = await readFile(join(root, 'src', 'main', 'index.ts'), 'utf8')
  const placed = index.indexOf('placeGuides()')
  const vault = index.indexOf('await ensureVault(')
  ok('the launch places the guides once the folder is known', vault > 0 && placed > vault, true)
}
ok('the spec says Lanes keeps it in .lanes', /`\.lanes\/mobile-pages\.md`/.test(SPEC), true)
ok('the spec says what changed, newest first', /## What changed/.test(SPEC), true)
ok('every thread is told to read it there', /Read \.lanes\/mobile-pages\.md in this folder first/.test(PAGES_PROMPT), true)

/* ---------- a folder with none yet ---------- */
const vault = join(work, 'vault')
await mkdir(vault)
setVault(vault)
const file = join(vault, '.lanes', 'mobile-pages.md')
ok('a first launch writes it', await placeGuides(), { 'mobile-pages.md': 'written' })
ok('whole, under the head', await read(file), WANT)

/* ---------- a launch that brings nothing new ---------- */
{
  const before = (await stat(file)).mtimeMs
  await settle(30)
  ok('the next launch finds it the same', await placeGuides(), { 'mobile-pages.md': 'same' })
  ok('and leaves the file untouched', (await stat(file)).mtimeMs, before)
}

/* ---------- a copy someone changed ---------- */
await writeFile(file, 'my own rules\n')
ok('a changed copy is written again', await placeGuides(), { 'mobile-pages.md': 'written' })
ok('back to what this Lanes ships', await read(file), WANT)

/* ---------- a guide that is a link ---------- */
{
  const outside = join(work, 'outside.md')
  await writeFile(outside, 'not the vault\'s\n')
  await rm(file)
  await symlink(outside, file)
  ok('a guide that is a link is written', await placeGuides(), { 'mobile-pages.md': 'written' })
  ok('the file it pointed at is untouched', await read(outside), 'not the vault\'s\n')
  ok('the link is now the guide itself', await read(file), WANT)
}

/* ---------- a .lanes out of the vault, or a file ---------- */
{
  const v = join(work, 'linked')
  const elsewhere = join(work, 'elsewhere')
  await mkdir(v)
  await mkdir(elsewhere)
  await symlink(elsewhere, join(v, '.lanes'))
  setVault(v)
  ok('a .lanes that leads out of the vault writes nothing', await placeGuides(), { 'mobile-pages.md': 'refused' })
  ok('nothing landed where it leads', await read(join(elsewhere, 'mobile-pages.md')), null)

  const f = join(work, 'flat')
  await mkdir(f)
  await writeFile(join(f, '.lanes'), 'a file\n')
  setVault(f)
  ok('a .lanes that is a file writes nothing', await placeGuides(), { 'mobile-pages.md': 'refused' })
  ok('and the file is left as it was', await read(join(f, '.lanes')), 'a file\n')
}

/* ---------- a build without it, and no folder ---------- */
{
  const v = join(work, 'bare')
  await mkdir(v)
  setVault(v)
  const empty = join(work, 'no-guides')
  await mkdir(empty)
  const warn = console.warn
  console.warn = () => {}
  ok('a guide missing from the build fails alone, without a throw', await placeGuides(empty), { 'mobile-pages.md': 'failed' })
  console.warn = warn
  ok('and writes nothing', await read(join(v, '.lanes', 'mobile-pages.md')), null)
  setVault('')
  ok('no folder yet, no guides', await placeGuides(), {})
}

await rm(work, { recursive: true, force: true })
console.log(`guides: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
