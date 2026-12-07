// EVERY PATH THE RENDERER HANDS MAIN STAYS IN THE VAULT — proved.
//
// A note crosses the IPC boundary as a vault-relative path, and main turns it
// back into a file. Most handlers made that turn with `startsWith(VAULT)`,
// which is no test at all for the paths that matter: `''`, `.` and `/` are the
// vault itself — `noteTrash('')` sent the whole vault to the Trash — and
// `../Vault-old/x` passes whenever a sibling folder's name begins with the
// vault's. Two handlers checked nothing. The skills' id admitted `..`, and
// `deleteSkill('..')` moved the vault's `.claude` into the trash.
//
// So every handler that takes a note's path goes through one guard
// (`vaultPath`, `main/notes.ts`), a skill's id may not be `.` or `..`, and the
// ids and state patches the renderer sends are checked at the door
// (`main/ipcGuard.ts`). An artifact's channels — its info, its mtime, its
// source opened as text, its comments read and changed — take a path through
// `artifactPath` and refuse the same paths, an `.html` spelling of each
// included.
//
// And every channel answers a window's own page only: main takes `ipcMain`
// in one module (`main/ipc.ts`), which asks `fromMainFrame` of each message
// before a handler runs, so a frame inside the window — an artifact's page —
// is answered with nothing. Red before: the artifact channels were not there,
// and index.ts and pdf.ts took `ipcMain` themselves, with no such question. Here each handler is fed the paths that are not notes —
// the vault itself, the root, home, `..`, a sibling folder with a note in it,
// `/etc/hosts`, a NUL — and must refuse every one with nothing touched: the
// stand-in for electron's `shell` is never asked to trash or show anything,
// and no file outside the vault is so much as stat'ed. The sibling's note is
// still there, unread. The same handlers still take a real note, spelled
// either way.
//
// Runs main's own modules, bundled for node with a stand-in for `electron`
// and a recorder over `fs`, against a vault it makes in a temporary directory.
//
//   node checks/ipc-paths.mjs
import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-ipc-paths-')))
// A sibling whose name begins with the vault's: the case `startsWith` misses.
const vault = join(work, 'Vault')
const sibling = join(work, 'Vault-old')
const SIBLING_NOTE = 'A note that is not in the vault.\n'

await mkdir(join(vault, 'notes'), { recursive: true })
await mkdir(join(vault, 'inbox'), { recursive: true })
await mkdir(join(vault, '.claude', 'skills', 'echo'), { recursive: true })
await mkdir(join(vault, '.claude', 'skills', 'echo-two'), { recursive: true })
await mkdir(sibling, { recursive: true })
await writeFile(join(vault, 'notes', 'a.md'), '# A\n\nThe note the handlers may touch.\n')
await writeFile(join(vault, 'notes', 'b.md'), '# B\n\nThe note that goes to the Trash.\n')
await writeFile(join(vault, 'inbox', 'x.md'), '# X\n\nWritten by an automation.\n')
const skill = (name) => `---\nname: ${name}\ndescription: >\n  A skill.\n---\n\n# ${name}\n`
await writeFile(join(vault, '.claude', 'skills', 'echo', 'SKILL.md'), skill('echo'))
await writeFile(join(vault, '.claude', 'skills', 'echo-two', 'SKILL.md'), skill('echo-two'))
await writeFile(join(sibling, 'x.md'), SIBLING_NOTE)

/* ---------- main's modules, as main runs them ---------- */

/** A module whose functions are the real ones, each call written down first. */
const recorder = (mod, names) =>
  `import * as real from '${mod}'\n` +
  'const log = (globalThis.__fs ??= [])\n' +
  names
    .map((n) => `export const ${n} = (...a) => (log.push([${JSON.stringify(n)}, String(a[0]), typeof a[1] === 'string' ? a[1] : null]), real.${n}(...a))`)
    .join('\n') +
  '\n'
const FS_PROMISES = ['access', 'appendFile', 'copyFile', 'cp', 'lstat', 'mkdir', 'open', 'readFile', 'readdir', 'realpath', 'rename', 'rm', 'stat', 'unlink', 'utimes', 'writeFile']
const FS = ['appendFileSync', 'copyFileSync', 'existsSync', 'lstatSync', 'mkdirSync', 'readFileSync', 'readdirSync', 'realpathSync', 'renameSync', 'rmSync', 'statSync', 'unlinkSync', 'writeFileSync']
const standIns = {
  name: 'stand-ins',
  setup(b) {
    b.onResolve({ filter: /^(node:)?fs(\/promises)?$/ }, (a) =>
      a.namespace === 'stand-in' ? undefined : { path: a.path.replace(/^node:/, ''), namespace: 'stand-in' }
    )
    b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
    b.onLoad({ filter: /.*/, namespace: 'stand-in' }, (a) => {
      if (a.path === 'fs/promises') return { contents: recorder('node:fs/promises', FS_PROMISES), loader: 'js', resolveDir: here }
      // And the flags a file is opened with, which are no call.
      if (a.path === 'fs') return { contents: `${recorder('node:fs', FS)}export const constants = real.constants\n`, loader: 'js', resolveDir: here }
      // Asked, never done: what main asks the shell for is the evidence.
      return {
        contents:
          'const asked = (globalThis.__shell ??= [])\n' +
          'export const shell = {\n' +
          "  trashItem: async (p) => { asked.push(['trashItem', p]) },\n" +
          "  showItemInFolder: (p) => { asked.push(['showItemInFolder', p]) },\n" +
          "  openPath: async (p) => { asked.push(['openPath', p]); return '' },\n" +
          "  openExternal: async (p) => { asked.push(['openExternal', p]) }\n" +
          '}\n' +
          'export const app = {}\n' +
          'export const protocol = { registerSchemesAsPrivileged() {}, handle() {} }\n',
        loader: 'js'
      }
    })
    // Asked, never run: the source opened as text is a command the record shows.
    b.onResolve({ filter: /^(node:)?child_process$/ }, () => ({ path: 'child_process', namespace: 'exec-stand-in' }))
    b.onLoad({ filter: /.*/, namespace: 'exec-stand-in' }, () => ({
      contents:
        'const ran = (globalThis.__exec ??= [])\n' +
        'export const execFile = (cmd, args, cb) => { ran.push([cmd, ...args]); cb?.(null, \'\', \'\') }\n' +
        'export const spawn = () => { throw new Error(\'spawn in a check\') }\n',
      loader: 'js'
    }))
  }
}
const bundle = async (contents, out) => {
  await build({
    stdin: { contents, resolveDir: root, loader: 'ts' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: join(work, out),
    logLevel: 'silent',
    plugins: [standIns]
  })
  return import(pathToFileURL(join(work, out)).href)
}

let failed = 0
let held = 0
const is = (ok, what, detail = '') => {
  held++
  if (ok) return
  failed++
  console.log(`  ✗ ${what}${detail ? `\n      ${detail}` : ''}`)
}
const j = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'string' ? x.replaceAll('\0', '\\0') : x))

const N = await bundle(
  "export * from './src/main/notes.ts'\nexport { deleteSkill, writeSkill, listSkills } from './src/main/skills.ts'\nexport { setVault } from './src/main/config.ts'\n",
  'main.mjs'
)
// The artifact channels, in a bundle of their own — the same notes.ts and
// config.ts inside it — so the rest still runs before they existed.
let AR = null
try {
  AR = await bundle(
    "export * from './src/main/artifacts.ts'\nexport { setVault } from './src/main/config.ts'\nexport { setReadOnlyFolders } from './src/main/notes.ts'\n",
    'artifacts.mjs'
  )
} catch (err) {
  is(false, 'main/artifacts.ts bundles', String(err.message ?? err).split('\n')[0])
}
// Told what index.ts tells them at launch — as the sample's state file says,
// that its `inbox/` is read only — and, below, the folder.
N.setReadOnlyFolders(['inbox/'])
// Its own bundle: before it existed, the rest of this was still worth running.
let G = null
try {
  G = await bundle("export * from './src/main/ipcGuard.ts'\n", 'guard.mjs')
} catch (err) {
  is(false, 'main/ipcGuard.ts bundles', String(err.message ?? err).split('\n')[0])
}

const fsLog = () => (globalThis.__fs ??= [])
const shellLog = () => (globalThis.__shell ??= [])
const WRITES = new Set(['appendFile', 'copyFile', 'cp', 'mkdir', 'rename', 'rm', 'unlink', 'utimes', 'writeFile', 'appendFileSync', 'copyFileSync', 'mkdirSync', 'renameSync', 'rmSync', 'unlinkSync', 'writeFileSync'])
/** Where a path the fs was asked about lies: in the vault, the vault itself, or out of it. */
const where = (p) => {
  const r = relative(vault, resolve(p))
  if (r === '') return 'the vault itself'
  return r.startsWith('..') || isAbsolute(r) ? 'outside' : 'inside'
}

/**
 * One call fed a path that is not a note: refused, the shell never asked,
 * nothing written anywhere, and nothing outside the vault — or the vault
 * itself — so much as looked at.
 */
const refuses = async (handler, input, call, refused) => {
  const fsFrom = fsLog().length
  const shellFrom = shellLog().length
  let got
  try {
    got = await call()
  } catch (err) {
    got = { threw: String(err) }
  }
  await N.drainWrites()
  const what = `${handler}(${j(input)})`
  is(refused(got), `${what} is refused`, j(got))
  const asked = shellLog().slice(shellFrom)
  is(!asked.length, `${what} asks the shell for nothing`, j(asked))
  const touched = fsLog()
    .slice(fsFrom)
    .filter(([op, p, to]) => WRITES.has(op) || where(p) !== 'inside' || (to && where(to) !== 'inside'))
  is(!touched.length, `${what} touches nothing, and looks at nothing outside the vault`, j(touched))
}

/* ---------- before there is a folder, nothing is a note ---------- */

// Main is told its folder at launch (index.ts, vaultChooser.ts). Until then a
// note's path is no path at all — not one in whatever directory the process
// happened to start in, where a write lands in somebody's working copy.
for (const [handler, call, refused] of [
  ['readNote', () => N.readNote('notes/a.md'), (r) => r === null],
  ['writeNote', () => N.writeNote('notes/a.md', 'words from nowhere\n'), (r) => r?.ok === false],
  ['writeNoteSync', () => N.writeNoteSync('notes/a.md', 'words from nowhere\n'), (r) => r?.ok === false],
  ['trashNote', () => N.trashNote('notes/b.md'), (r) => r?.ok === false],
  ['revealNote', () => N.revealNote('notes/a.md'), (r) => r === false],
  ['noteMtime', () => N.noteMtime('notes/a.md'), (r) => r === null],
  ['renameNote', () => N.renameNote('notes/a.md', 'Renamed'), (r) => r?.ok === false],
  ['moveNote', () => N.moveNote('notes/a.md', 'later'), (r) => r?.ok === false],
  ['createUntitled', () => N.createUntitled(''), (r) => r?.ok === false],
  ['createNote', () => N.createNote('Made', ''), (r) => r?.ok === false],
  ['writeSkill', () => N.writeSkill('echo', 'Echo', 'Says it back.'), (r) => r?.ok === false],
  ['deleteSkill', () => N.deleteSkill('echo-two'), (r) => r?.ok === false],
  ['listSkills', () => N.listSkills(), (r) => Array.isArray(r) && r.length === 0]
]) {
  await refuses(`${handler}, with no folder yet,`, 'notes/a.md', call, refused)
}
N.setVault(vault)
// A page for the artifact channels to take, and the vault's own real path read
// once, as the app reads it at its first artifact — outside every refusal below.
await writeFile(join(vault, 'notes', 'page.html'), '<title>A page</title>\n')
await writeFile(join(vault, '.claude', 'hooks.html'), '<p>not an artifact</p>\n')
if (AR) {
  AR.setVault(vault)
  await AR.artifactMtime('notes/page.html')
}

/* ---------- every note handler, fed what is not a note ---------- */

const NOT_NOTES = [
  '',
  '.',
  './',
  '/',
  '../x',
  '../x.md',
  'notes/../../x.md',
  '/etc/hosts',
  '~/x',
  '~/x.md',
  `${sibling}/x.md`,
  `../${basename(sibling)}/x.md`,
  'a\0b',
  'notes/a.md\0.txt'
]
const HANDLERS = [
  ['readNote', (p) => N.readNote(p), (r) => r === null],
  ['writeNote', (p) => N.writeNote(p, 'words from nowhere\n'), (r) => r?.ok === false],
  ['writeNoteSync', (p) => N.writeNoteSync(p, 'words from nowhere\n'), (r) => r?.ok === false],
  ['trashNote', (p) => N.trashNote(p), (r) => r?.ok === false],
  ['revealNote', (p) => N.revealNote(p), (r) => r === false],
  ['noteMtime', (p) => N.noteMtime(p), (r) => r === null],
  ['noteOwnChange', (p) => N.noteOwnChange(p), (r) => r === false],
  ['renameNote', (p) => N.renameNote(p, 'Renamed'), (r) => r?.ok === false],
  ['moveNote', (p) => N.moveNote(p, 'notes'), (r) => r?.ok === false]
]
for (const [handler, call, refused] of HANDLERS) {
  for (const input of NOT_NOTES) await refuses(handler, input, () => call(input), refused)
}

/* ---------- the artifact channels, fed what is not an artifact ---------- */

const execLog = () => (globalThis.__exec ??= [])
if (AR) {
  const NOT_PAGES = [
    ...NOT_NOTES,
    ...NOT_NOTES.filter((p) => p && !p.endsWith('/')).map((p) => `${p}.html`),
    '.claude/hooks.html',
    '.lanes/actions/x.html',
    '.lanes/artifact-state/x.html',
    '.lanes/comments/x.html',
    'notes/a.md',
    'notes/missing.html'
  ]
  const PAGE_HANDLERS = [
    ['artifactInfo', (p) => AR.artifactInfo(p), (r) => r === null],
    ['artifactMtime', (p) => AR.artifactMtime(p), (r) => r === null],
    ['openArtifactSource', (p) => AR.openArtifactSource(p), (r) => r === false],
    ['artifactComments', (p) => AR.artifactComments(p), (r) => r === null],
    // Asked with the frame showing that very address, so what refuses it is
    // the path's guard, not the frame.
    ['artifactShown', (p) => (typeof AR.artifactShown === 'function' ? AR.artifactShown(p, [`lanes-artifact://vault/${p}`]) : 'missing'), (r) => r === false],
    ['artifactActs', (p) => (typeof AR.artifactActs === 'function' ? AR.artifactActs(p, '', [`lanes-artifact://vault/${p}`]) : 'missing'), (r) => r === null],
    ['openArtifactActs', (p) => (typeof AR.openArtifactActs === 'function' ? AR.openArtifactActs(p) : 'missing'), (r) => r === false],
    ['getPageState', (p) => (typeof AR.getPageState === 'function' ? AR.getPageState(p, [`lanes-artifact://vault/${p}`]) : 'missing'), (r) => r?.ok === false && r.reason === 'refused'],
    ['setPageState', (p) => (typeof AR.setPageState === 'function' ? AR.setPageState(p, '{"a":1}', [`lanes-artifact://vault/${p}`]) : 'missing'), (r) => r?.ok === false && r.reason === 'refused'],
    ['pageStateInfo', (p) => (typeof AR.pageStateInfo === 'function' ? AR.pageStateInfo(p) : 'missing'), (r) => r === null],
    ['resetPageState', (p) => (typeof AR.resetPageState === 'function' ? AR.resetPageState(p) : 'missing'), (r) => r === false],
    [
      'actOnArtifact',
      (p) => (typeof AR.actOnArtifact === 'function' ? AR.actOnArtifact(p, '{"action":"done","item":"x"}', [`lanes-artifact://vault/${p}`]) : 'missing'),
      (r) => r?.ok === false && r.reason === 'refused'
    ],
    [
      'changeArtifactComments',
      (p) => AR.changeArtifactComments(p, { kind: 'add', text: 'x', anchor: { selector: 'p', tag: 'p', quote: { exact: 'x', prefix: '', suffix: '' } } }),
      (r) => r?.ok === false && r.reason === 'refused'
    ]
  ]
  const ranBefore = execLog().length
  for (const [handler, call, refused] of PAGE_HANDLERS) {
    for (const input of NOT_PAGES) await refuses(handler, input, () => call(input), refused)
  }
  is(execLog().length === ranBefore, 'no refused page was opened as text', j(execLog().slice(ranBefore)))
  const info = await AR.artifactInfo('./notes/page.html')
  is(info?.path === 'notes/page.html' && info.title === 'A page', 'a page is read, by its one spelling and its <title>', j(info))
  is(typeof (await AR.artifactMtime('notes/page.html')) === 'number', 'its mtime is asked')
  if (typeof AR.artifactShown !== 'function') is(false, 'main/artifacts.ts asks which page the frame shows (artifactShown)')
  else {
    const APP = 'http://localhost:5173/'
    is(AR.artifactShown('notes/page.html', [APP, 'lanes-artifact://vault/notes/page.html?r=2']) === true, 'a page its frame shows is shown')
    is(AR.artifactShown('./notes/page.html', ['lanes-artifact://vault/notes/page.html']) === true, 'by either spelling of its path')
    is(AR.artifactShown('notes/page.html', ['lanes-artifact://vault/notes/other.html']) === false, 'a page whose frame went to another is not')
    is(AR.artifactShown('notes/page.html', [APP]) === false, 'nor one with no frame')
  }
  is(!existsSync(join(vault, '.lanes', 'actions')), 'no refused page made an action log, nor its folder')
  if (typeof AR.actOnArtifact !== 'function') is(false, 'main/artifacts.ts writes a page’s acts down (actOnArtifact)')
  else {
    const DONE = '{"action":"done","item":"x"}'
    const other = await AR.actOnArtifact('notes/page.html', DONE, ['lanes-artifact://vault/notes/other.html'])
    is(other?.ok === false && other.reason === 'refused', 'an act for a page whose frame went to another is refused', j(other))
    const none = await AR.actOnArtifact('notes/page.html', DONE, ['http://localhost:5173/'])
    is(none?.ok === false && none.reason === 'refused', 'and one with no frame', j(none))
    is(!existsSync(join(vault, '.lanes', 'actions')), 'and nothing was written for either')
  }
  if (typeof AR.artifactActs !== 'function') is(false, 'main/artifacts.ts says how a page’s acts stand (artifactActs)')
  else {
    is((await AR.artifactActs('notes/page.html', '', ['lanes-artifact://vault/notes/other.html'])) === null, 'how a page’s acts stand is not told when its frame went to another')
    const none = await AR.artifactActs('notes/page.html', '', ['lanes-artifact://vault/notes/page.html'])
    is(none?.stamp === 'none' && none.total === 0, 'nor made: a page with no log has no acts', j(none))
    is(!existsSync(join(vault, '.lanes', 'actions')), 'and asking made nothing')
  }
  if (typeof AR.setPageState !== 'function' || typeof AR.getPageState !== 'function') is(false, 'main/artifacts.ts keeps a page’s state (getPageState, setPageState)')
  else {
    const away = ['lanes-artifact://vault/notes/other.html']
    const got = await AR.getPageState('notes/page.html', away)
    is(got?.ok === false && got.reason === 'refused', 'a page’s state is not read for a frame that went to another', j(got))
    const set = await AR.setPageState('notes/page.html', '{"a":1}', away)
    is(set?.ok === false && set.reason === 'refused', 'nor kept for one', j(set))
    await AR.flushPageStates?.()
    is(!existsSync(join(vault, '.lanes', 'artifact-state')), 'no refused page made a state file, nor its folder')
  }
  const opened = await AR.openArtifactSource('notes/page.html')
  is(
    opened === true && j(execLog().slice(ranBefore)) === j([['open', '-t', join(vault, 'notes', 'page.html')]]),
    'its source is opened as text, and only that file',
    j(execLog().slice(ranBefore))
  )
}
// A move's target is a path from the renderer too.
for (const folder of ['..', `../${basename(sibling)}`, '~', 'a\0b']) {
  await refuses('moveNote', ['notes/a.md', folder], () => N.moveNote('notes/a.md', folder), (r) => r?.ok === false)
}

// Making a note takes a FOLDER, and there `''`, `.` and `/` are the vault's
// root, as a typed folder means them — see below. What it may not do is leave.
const LEAVING = ['../x', `../${basename(sibling)}`, 'notes/../..', '~/x', '~', 'a\0b']
for (const into of LEAVING) {
  await refuses('createUntitled', into, () => N.createUntitled(into), (r) => r?.ok === false)
  await refuses('createNote', ['Made', into], () => N.createNote('Made', into), (r) => r?.ok === false)
}
await refuses('createNote', '../x/Made', () => N.createNote('../x/Made', ''), (r) => r?.ok === false)

/* ---------- a note is a file, and the inbox is read only however it is spelled ---------- */

await refuses('trashNote', 'notes', () => N.trashNote('notes'), (r) => r?.ok === false)
is(existsSync(join(vault, 'notes', 'a.md')), 'a folder is not trashed as a note: its notes are all still there')
for (const spelled of ['./inbox/x.md', 'notes/../inbox/x.md', 'inbox//x.md']) {
  await refuses('writeNote', spelled, () => N.writeNote(spelled, 'over the inbox\n'), (r) => r?.ok === false)
  await refuses('writeNoteSync', spelled, () => N.writeNoteSync(spelled, 'over the inbox\n'), (r) => r?.ok === false)
  await refuses('trashNote', spelled, () => N.trashNote(spelled), (r) => r?.ok === false)
}
is((await readFile(join(vault, 'inbox', 'x.md'), 'utf8')).includes('Written by an automation.'), 'the inbox note is as the automation left it')

/* ---------- a note is a `.md` file the vault's notes are: not settings, not a hidden folder's ---------- */

// The vault's `.claude/settings.json` is what a Claude session started in the
// vault reads its hooks from; a note handler that would write it would let a
// page run commands. Only a note — a `.md` file outside the hidden folders the
// note walk skips — is written, trashed or moved.
await writeFile(join(vault, '.claude', 'settings.json'), '{}\n')
await writeFile(join(vault, 'notes', 'sheet.csv'), 'a,b\n')
for (const spelled of ['.claude/settings.json', '.claude/skills/echo/SKILL.md', 'notes/sheet.csv', 'notes/script.sh', '.hidden/x.md']) {
  await refuses('writeNote', spelled, () => N.writeNote(spelled, '{"hooks":{}}\n'), (r) => r?.ok === false)
  await refuses('writeNoteSync', spelled, () => N.writeNoteSync(spelled, '{"hooks":{}}\n'), (r) => r?.ok === false)
  await refuses('trashNote', spelled, () => N.trashNote(spelled), (r) => r?.ok === false)
  await refuses('renameNote', spelled, () => N.renameNote(spelled, 'Renamed'), (r) => r?.ok === false)
  await refuses('moveNote', spelled, () => N.moveNote(spelled, 'notes'), (r) => r?.ok === false)
}
await refuses('moveNote', ['notes/a.md', '.claude'], () => N.moveNote('notes/a.md', '.claude'), (r) => r?.ok === false)
is(
  existsSync(join(vault, '.claude', 'settings.json')) && (await readFile(join(vault, '.claude', 'settings.json'), 'utf8')) === '{}\n',
  'the vault’s Claude settings are where and as they were'
)

/* ---------- the skills: an id is a folder's name, never `.` or `..` ---------- */

for (const id of ['..', '.', '', '../..', 'a/b', 'a\0b']) {
  await refuses('deleteSkill', id, () => N.deleteSkill(id), (r) => r?.ok === false)
  await refuses('writeSkill', id, () => N.writeSkill(id, 'Name', 'What it does.'), (r) => r?.ok === false)
}
is(existsSync(join(vault, '.claude', 'skills', 'echo', 'SKILL.md')), 'the vault’s .claude and its skills are all still there')
is(!existsSync(join(vault, '.trash', 'skills')) || !existsSync(join(vault, '.trash', 'skills', '..-2')), 'nothing of .claude went to the skills’ trash')

/* ---------- the sibling's note: there, and never read ---------- */

is((await readFile(join(sibling, 'x.md'), 'utf8')) === SIBLING_NOTE, 'the sibling folder’s note is still there, as it was')
const lookedAt = fsLog().filter(([, p, to]) => p.startsWith(sibling) || (to && to.startsWith(sibling)))
is(!lookedAt.length, 'and nothing in main so much as looked at it', j(lookedAt))
is(!shellLog().length, 'the shell was asked for nothing at all, by any of it', j(shellLog()))

/* ---------- the guard itself ---------- */

if (typeof N.vaultPath !== 'function') is(false, 'notes.ts has one guard, vaultPath')
else {
  for (const p of NOT_NOTES) is(N.vaultPath(p) === null, `vaultPath(${j(p)}) is null`, j(N.vaultPath(p)))
  for (const [p, want] of [
    ['notes/a.md', 'notes/a.md'],
    ['./notes/a.md', 'notes/a.md'],
    ['notes//a.md', 'notes/a.md'],
    ['notes/./a.md', 'notes/a.md'],
    ['other/../notes/a.md', 'notes/a.md']
  ]) {
    is(N.vaultPath(p) === want, `vaultPath(${j(p)}) is ${want}`, j(N.vaultPath(p)))
  }
}

/* ---------- and the same handlers still take a real note ---------- */

const read = await N.readNote('./notes/a.md')
is(read?.path === 'notes/a.md' && read.body.includes('The note the handlers may touch.'), 'a note is read, spelled either way, and answered by its one spelling', j(read?.path))
is(typeof (await N.noteMtime('notes/a.md')) === 'number', 'its mtime is asked')
const wrote = await N.writeNote('notes/a.md', '# A\n\nWritten here.\n', read?.edited)
is(wrote?.ok === true && (await readFile(join(vault, 'notes', 'a.md'), 'utf8')) === '# A\n\nWritten here.\n', 'a note is written', j(wrote))
is((await N.revealNote('notes/a.md')) === true, 'a note is shown in the Finder')
is((await N.trashNote('notes/b.md'))?.ok === true, 'a note goes to the Trash')
const asked = shellLog()
is(
  j(asked) === j([['showItemInFolder', join(vault, 'notes', 'a.md')], ['trashItem', join(vault, 'notes', 'b.md')]]),
  'and the shell is asked for exactly those two, and those files',
  j(asked)
)
const blank = await N.createUntitled('')
is(blank?.ok === true && blank.path === 'untitled.md', 'an untitled note is made at the vault’s root', j(blank))
const rooted = await N.createUntitled('/')
is(rooted?.ok === true && rooted.path === 'untitled-2.md', 'and `/`, as a typed folder, is that root too', j(rooted))
const made = await N.createNote('/notes/Kickoff', '')
is(made?.ok === true && made.path === 'notes/kickoff.md', 'a typed `/notes/…` is the vault’s notes folder', j(made))
const moved = await N.moveNote('notes/kickoff.md', 'later')
is(moved?.ok === true && moved.path === 'later/kickoff.md', 'a note is moved', j(moved))
is((await N.writeSkill('echo', 'Echo', 'Says it back.'))?.ok === true, 'a skill is written')
is((await N.deleteSkill('echo-two'))?.ok === true && existsSync(join(vault, '.trash', 'skills', 'echo-two', 'SKILL.md')), 'a skill goes to the vault’s trash')

/* ---------- a window's own page, and nothing framed in it ---------- */

if (G && typeof G.fromMainFrame !== 'function') is(false, 'ipcGuard.ts asks where a message came from (fromMainFrame)')
else if (G) {
  const main = { url: 'http://localhost:5173/' }
  const framed = { url: 'lanes-artifact://vault/notes/page.html' }
  is(G.fromMainFrame({ senderFrame: main, sender: { mainFrame: main } }) === true, 'the main frame is answered')
  is(G.fromMainFrame({ senderFrame: framed, sender: { mainFrame: main } }) === false, 'a frame inside the window is not')
  is(G.fromMainFrame({ senderFrame: { ...main }, sender: { mainFrame: main } }) === false, 'a frame that only looks like the main one is not')
  for (const [what, e] of [
    ['no frame', { senderFrame: null, sender: { mainFrame: main } }],
    ['a frame gone', { senderFrame: undefined, sender: { mainFrame: undefined } }],
    ['no sender', { senderFrame: main }],
    ['nothing at all', undefined],
    ['not an event', 'lanes:noteWrite']
  ]) {
    is(G.fromMainFrame(e) === false, `${what} is not answered`)
  }
}
// Which pages a window's frames show: read off the event, its main frame left out.
if (G && typeof G.framesOf !== 'function') is(false, 'ipcGuard.ts reads the frames inside a window (framesOf)')
else if (G) {
  const main = { url: 'http://localhost:5173/' }
  const page = { url: 'lanes-artifact://vault/notes/page.html?r=1' }
  main.framesInSubtree = [main, page]
  is(j(G.framesOf({ senderFrame: main, sender: { mainFrame: main } })) === j([page.url]), 'the frames inside the window, the main frame left out')
  const gone = {}
  Object.defineProperty(gone, 'url', { get() { throw new Error('Render frame was disposed') } })
  const withGone = { url: main.url }
  withGone.framesInSubtree = [withGone, gone, page]
  is(j(G.framesOf({ sender: { mainFrame: withGone } })) === j([page.url]), 'a frame gone by the time it is asked is left out')
  for (const [what, e] of [
    ['no sender', { senderFrame: main }],
    ['no main frame', { sender: {} }],
    ['frames that are no list', { sender: { mainFrame: { framesInSubtree: 'lanes-artifact://vault/notes/page.html' } } }],
    ['nothing at all', undefined],
    ['not an event', 'lanes:artifactShown']
  ]) {
    is(j(G.framesOf(e)) === '[]', `${what}: no frames`)
  }
}
// And no handler is opened any other way: `ipcMain` is main/ipc.ts's alone.
{
  const ts = (await import('typescript')).default
  const { readdir } = await import('node:fs/promises')
  const others = []
  for (const f of await readdir(join(root, 'src', 'main'))) {
    if (!/\.ts$/.test(f) || f === 'ipc.ts') continue
    const text = await readFile(join(root, 'src', 'main', f), 'utf8')
    const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const visit = (node) => {
      if (ts.isIdentifier(node) && node.text === 'ipcMain') {
        others.push(`src/main/${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`)
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  is(others.length === 0, 'ipcMain is taken by main/ipc.ts alone, where every message is asked fromMainFrame first', others.slice(0, 12).join(', '))
  // And each channel a page's call reaches main by hands main the frames it
  // read, so it answers only the page the frame shows.
  const index = await readFile(join(root, 'src', 'main', 'index.ts'), 'utf8')
  for (const channel of ['artifactShown', 'artifactAct', 'artifactActs', 'artifactState', 'artifactStateSet']) {
    const at = index.indexOf(`handle('lanes:${channel}'`)
    const line = at === -1 ? '' : index.slice(at, index.indexOf('\n', at))
    is(/^handle\('lanes:\w+', \(e, [^)]*\) => \w+\(.*framesOf\(e\)\)\)$/.test(line), `lanes:${channel} hands main the frames it read (framesOf(e))`, line || 'no such handler')
  }
}

/* ---------- ids and state patches, at the door ---------- */

if (G) {
  const { isSessionId, sanitizeStatePatch } = G
  for (const id of ['../x', '', 'x', '../../../../etc/hosts', `${randomUUID()}/..`, `../${randomUUID()}`.slice(0, 36), 42, null, undefined]) {
    is(isSessionId(id) === false, `isSessionId(${j(id)}) is false`)
  }
  const real = randomUUID()
  is(isSessionId(real) === true && isSessionId(real.toUpperCase()) === true, 'a real session id is one', real)

  const same = (got, want, what) => is(j(got) === j(want), what, `${j(got)}\n      want ${j(want)}`)
  const given = { safety: 'yolo', theme: 'dark', marks: ['notes/a.md'] }
  same(sanitizeStatePatch(given), { theme: 'dark', marks: ['notes/a.md'] }, 'a safety that is no safety is dropped; the rest stands untouched')
  same(given.safety, 'yolo', 'and what was given is not changed')
  same(sanitizeStatePatch({ safety: 'guarded' }), { safety: 'guarded' }, 'a real safety stands')
  same(sanitizeStatePatch({ safety: 3 }), {}, 'a number is no safety')
  const prompt = { id: 'p1', name: 'Morning', text: '/morning', safety: 'root' }
  same(
    sanitizeStatePatch({ prompts: [prompt, { id: 'p2', name: 'Evening', text: 'x', safety: 'standard' }] }),
    { prompts: [{ id: 'p1', name: 'Morning', text: '/morning' }, { id: 'p2', name: 'Evening', text: 'x', safety: 'standard' }] },
    'a prompt’s wrong safety is dropped, and the prompt kept'
  )
  same(sanitizeStatePatch({ prompts: 'all of them' }), {}, 'prompts that are not a list are dropped')
  same(sanitizeStatePatch({ prompts: [prompt, 7] }), {}, 'a list with a non-prompt in it is dropped whole, not saved short')
  // The folder Lanes works in is main's to choose, in its own picker: a page's
  // `/` would be relaunched on as the vault, every note guard measured from it.
  same(sanitizeStatePatch({ vault: '/x/Vault' }), {}, 'a vault from the page is dropped')
  same(sanitizeStatePatch({ vault: '/', theme: 'dark' }), { theme: 'dark' }, 'even the root, and the rest of that patch still lands')
  same(sanitizeStatePatch({ vault: 42 }), {}, 'a vault that is not a string is dropped too')
  same(sanitizeStatePatch({ newNoteFolder: '' }), { newNoteFolder: '' }, 'an empty new-note folder is the root, and stands')
  same(sanitizeStatePatch({ newNoteFolder: null }), {}, 'a null one is dropped')
  same(sanitizeStatePatch({ readOnlyFolders: ['inbox/'] }), { readOnlyFolders: ['inbox/'] }, 'read-only folders that are strings stand')
  same(sanitizeStatePatch({ readOnlyFolders: ['inbox/', 1] }), {}, 'read-only folders with a number in them are dropped')
  const lane = { id: 'garden', name: 'Garden', folder: 'projects/garden', purpose: 'Growing things' }
  same(sanitizeStatePatch({ lanes: [lane, { id: 'k', name: 'K', folder: 'k' }] }), { lanes: [lane, { id: 'k', name: 'K', folder: 'k' }] }, 'lanes of the right shape stand')
  same(sanitizeStatePatch({ lanes: [{ id: 'k', name: 'K' }] }), {}, 'a lane with no folder drops the lanes')
  same(sanitizeStatePatch({ lanes: [{ ...lane, purpose: 3 }] }), {}, 'a lane whose purpose is a number drops the lanes')
  same(sanitizeStatePatch({ lanes: 'garden' }), {}, 'lanes that are not a list are dropped')
  // Home: the artifact the top bar's house brings back, by its vault path, or none.
  same(sanitizeStatePatch({ homeArtifact: 'projects/garden/home.html' }), { homeArtifact: 'projects/garden/home.html' }, 'a home that is a path stands')
  same(sanitizeStatePatch({ homeArtifact: null }), { homeArtifact: null }, 'no home stands: home cleared')
  same(sanitizeStatePatch({ homeArtifact: 4 }), {}, 'a home that is a number is dropped')
  same(sanitizeStatePatch({ homeArtifact: ['a.html'] }), {}, 'a home that is a list is dropped')
  for (const p of [null, 'safety', 3, ['x']]) same(sanitizeStatePatch(p), {}, `a patch that is no object (${j(p)}) is nothing`)
}

await N.drainWrites()
await rm(work, { recursive: true, force: true })

console.log(
  failed
    ? `\n${failed} of ${held} failed`
    : `all ${held} ipc-paths assertions hold (every path handler refuses what is not a note, and nothing outside the vault is touched)`
)
process.exit(failed ? 1 : 0)
