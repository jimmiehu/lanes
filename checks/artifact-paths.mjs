// AN ARTIFACT, AND WHAT ITS PAGE LOADS, ARE FILES IN THE VAULT — proved.
//
// Main serves an artifact's page, and every file that page asks for, under its
// own scheme (`lanes-artifact://vault/<path>`), and lets the frame navigate
// only to an artifact. The page is a stranger's as often as Claude's, so every
// path it names goes through one of two guards in main (src/main/notes.ts,
// beside `notePath`):
//
//  - `artifactPath` — `vaultPath`, an `.html` or `.htm` file outside the hidden
//    and skipped folders the note walk never enters, and still all of that
//    once every symlink is followed;
//  - `assetPath` — the same, for a file whose extension is on the list
//    (`ASSET_TYPES`: styles, scripts, data, images, fonts, media).
//
// Both refuse the vault itself, `..`, an absolute path, `~`, a sibling folder
// whose name begins with the vault's, a NUL, the vault's `.claude/` and
// `.git/`, Lanes' own `.lanes/` where comments are kept, a link out of the
// vault, a link that leads into a hidden folder, and a file that is not there.
// An artifact is never a note, and a page is never an asset.
//
// Red before: there were no such guards to ask.
//
// Runs main's own notes.ts, bundled for node with a stand-in for electron,
// against a vault it makes in a temporary directory.
//
//   node checks/artifact-paths.mjs
import { build } from 'esbuild'
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-artifact-paths-')))
// Through a link of its own, as /tmp is /private/tmp: the guard must make both ends real.
const realVault = join(work, 'Vault')
const vault = join(work, 'VaultLink')
const sibling = join(work, 'Vault-old')
const outside = join(work, 'elsewhere')

for (const d of ['garden', '.claude', '.git', '.lanes/comments/garden', 'node_modules', '.hidden']) {
  await mkdir(join(realVault, d), { recursive: true })
}
await mkdir(sibling, { recursive: true })
await mkdir(outside, { recursive: true })
const put = (p, text = 'x\n') => writeFile(p, text)
await put(join(realVault, 'garden/plan.html'), '<title>Beds</title>')
await put(join(realVault, 'garden/PLAN2.HTM'), '<title>Two</title>')
await put(join(realVault, 'garden/style.css'), 'p{}')
await put(join(realVault, 'garden/data.json'), '{}')
await put(join(realVault, 'garden/pic.png'))
await put(join(realVault, 'garden/note.md'), '# Note\n')
await put(join(realVault, 'garden/run.sh'), 'echo hi\n')
await put(join(realVault, 'garden/page.php'))
await put(join(realVault, '.claude/settings.json'), '{"hooks":{}}\n')
await put(join(realVault, '.claude/x.css'))
await put(join(realVault, '.git/config'))
await put(join(realVault, '.lanes/comments/x.json'), '{}')
await put(join(realVault, '.lanes/comments/garden/plan.html.json'), '{}')
await put(join(realVault, 'node_modules/x.html'))
await put(join(realVault, '.hidden/x.html'))
await put(join(sibling, 'x.html'))
await put(join(outside, 'x.html'))
await put(join(outside, 'x.css'))
await symlink(realVault, vault)
// A link out of the vault, by file and by folder.
await symlink(join(outside, 'x.html'), join(realVault, 'garden/out.html'))
await symlink(join(outside, 'x.css'), join(realVault, 'garden/out.css'))
await symlink(outside, join(realVault, 'garden/linked'))
// A link inside it that leads into a hidden folder, and one that leads to a page.
await symlink('../.claude/settings.json', join(realVault, 'garden/settings.json'))
await symlink('../.claude/x.css', join(realVault, 'garden/hidden.css'))
await symlink('plan.html', join(realVault, 'garden/alias.css'))
// And one between two real files of the vault, which is a file of the vault.
await symlink('style.css', join(realVault, 'garden/same.css'))
await symlink('plan.html', join(realVault, 'garden/same.html'))

let pass = 0
let fail = 0
const j = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'string' ? x.replaceAll('\0', '\\0') : x))
const is = (name, got, want) => {
  if (j(got) === j(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${j(got)}\n       want ${j(want)}`)
  }
}

let N = null
try {
  await build({
    stdin: {
      contents: "export * from './src/main/notes.ts'\nexport { setVault } from './src/main/config.ts'\n",
      resolveDir: root,
      loader: 'ts'
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: join(work, 'notes.mjs'),
    logLevel: 'silent',
    plugins: [
      {
        name: 'electron',
        setup(b) {
          b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
          b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
            contents: 'export const shell = {}\nexport const app = {}\n',
            loader: 'js'
          }))
        }
      }
    ]
  })
  N = await import(pathToFileURL(join(work, 'notes.mjs')).href)
} catch (err) {
  is('main/notes.ts bundles', String(err?.message ?? err).split('\n')[0], 'it does')
}

if (N && (typeof N.artifactPath !== 'function' || typeof N.assetPath !== 'function')) {
  is('notes.ts has artifactPath and assetPath beside notePath', [typeof N.artifactPath, typeof N.assetPath], ['function', 'function'])
  N = null
}

if (N) {
  const { artifactPath, assetPath, setVault } = N

  // Before there is a folder, nothing is either.
  is('no folder yet: no artifact', artifactPath('garden/plan.html'), null)
  is('no folder yet: no asset', assetPath('garden/style.css'), null)
  setVault(vault)

  /* ---------- what neither is ---------- */
  const NEITHER = [
    '',
    '.',
    './',
    '/',
    '../x',
    '../x.html',
    '../x.css',
    'garden/../../x.html',
    '/etc/hosts',
    join(realVault, 'garden/plan.html'),
    '~/x',
    '~/x.html',
    '~/x.css',
    `${sibling}/x.html`,
    `../${basename(sibling)}/x.html`,
    'a\0b.html',
    'garden/plan.html\0.css',
    '.claude/settings.json',
    '.claude/x.css',
    '.git/config',
    '.lanes/comments/x.json',
    '.lanes/comments/garden/plan.html.json',
    'node_modules/x.html',
    '.hidden/x.html'
  ]
  for (const p of NEITHER) {
    is(`artifactPath(${j(p)}) is null`, artifactPath(p), null)
    is(`assetPath(${j(p)}) is null`, assetPath(p), null)
  }

  /* ---------- an artifact ---------- */
  for (const p of [
    'garden/style.css',
    'garden/note.md',
    'garden/run.sh',
    'garden/page.php',
    'garden/out.html',
    'garden/linked/x.html',
    'garden/missing.html',
    'garden'
  ]) {
    is(`artifactPath(${j(p)}) is null`, artifactPath(p), null)
  }
  is('an artifact', artifactPath('garden/plan.html'), 'garden/plan.html')
  is('an artifact, spelled another way, is answered in the walk’s spelling', artifactPath('./garden//plan.html'), 'garden/plan.html')
  is('an artifact in capitals', artifactPath('garden/PLAN2.HTM'), 'garden/PLAN2.HTM')
  is('a link to an artifact of the vault is one', artifactPath('garden/same.html'), 'garden/same.html')

  /* ---------- an asset ---------- */
  for (const p of [
    'garden/plan.html',
    'garden/PLAN2.HTM',
    'garden/note.md',
    'garden/run.sh',
    'garden/page.php',
    'garden/out.css',
    'garden/linked/x.css',
    'garden/settings.json',
    'garden/hidden.css',
    'garden/alias.css',
    'garden/missing.css'
  ]) {
    is(`assetPath(${j(p)}) is null`, assetPath(p), null)
  }
  for (const p of ['garden/style.css', 'garden/data.json', 'garden/pic.png', 'garden/same.css']) {
    is(`assetPath(${j(p)}) is itself`, assetPath(p), p)
  }
}

await rm(work, { recursive: true, force: true })
console.log(`artifact-paths: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
