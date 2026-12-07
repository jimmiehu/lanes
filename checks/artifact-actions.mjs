// WHAT A PAGE ASKS DONE IS WRITTEN DOWN BY MAIN, AND ONLY WHERE MAIN SAYS.
//
// A page's act (`window.lanes.act(intent)`) is never done by Lanes: main
// writes it down, one line in the artifact's own action log,
// `.lanes/actions/<the artifact's path>.jsonl` — the path derived by main from
// an artifact path `artifactPath` allowed and the window's frame shows, never
// handed in (src/main/artifacts.ts, `actOnArtifact`). Here:
//
//  - the path rule: an artifact's log is at `.lanes/actions/<path>.jsonl`, its
//    reader's status file beside it at `<path>.status.json`; asked for
//    anything that is no artifact — the vault, `..`, an absolute path, a NUL,
//    a note, a page in `.claude/` or `.lanes/`, a page that is not there — or
//    for an artifact the frame does not show, main answers `refused` and
//    makes nothing, not even a folder;
//  - the intent: not a string, not JSON, over 4 KiB, or not one `readIntent`
//    reads — refused, saying which field, nothing written;
//  - two acts make two whole lines, in order, each with an id and a time of
//    main's own, the artifact's path, and the intent as read; each answered
//    with the id and time its line has;
//  - sixty in a minute for one artifact, and the sixty-first is `too-fast`,
//    while another artifact still acts;
//  - twenty at once: twenty whole lines, none lost, none run into another;
//  - a last line left without its end is ended first, and spoils nothing after;
//  - at 1 MiB the log is written again whole, without the lines its reader's
//    status file settles: the rest stay, in order, a line that is not Lanes'
//    included; nothing settled, or a status file that does not read, and the
//    act is `full`, the log and the status file byte for byte as they were;
//  - a `.lanes` that is a link out of the vault, a folder under it that is
//    one, a log that is a link out, or a second name for a file elsewhere (a
//    hard link), or a folder: refused, and nothing written where it leads;
//  - a page gone, its comments attached to another artifact (⌘K): its log
//    stays where it was, byte for byte, and the other artifact gains none;
//  - how they stand (`artifactActs`), for the window's tick: nothing for a
//    page that is no artifact or that the frame does not show; no log, no
//    acts, and nothing made for asking; every act `pending` until the
//    reader's status file says otherwise, then as it says, with how many in
//    all and how many waiting; asked again with the stamp it gave, nothing
//    new, until the log or the status file moves; a status file of nonsense,
//    or one that is a link out, is unreadable — every act `pending`, the file
//    as it was; a folder that leads out of the vault is no acts, nothing read;
//  - the log opened as text (`openArtifactActs`): the one file main derives,
//    with `open -t`, and nothing for a page with no log or no artifact;
//  - what a page keeps (`window.lanes.state`): at
//    `.lanes/artifact-state/<path>.json`, for the page the frame shows alone,
//    refused for anything else with nothing made; a set waits a second for
//    the next, so two 100 ms apart are one write, of the second; the same
//    value again writes nothing; what waits is what `get` answers, and is
//    written at once by `flushPageStates`; a state file of nonsense, a link
//    or a second name is unreadable — `get` and `set` say so, and it is never
//    written over or taken away; a `.lanes` or a folder under it that leads
//    out of the vault makes nothing there; reset takes the file and what
//    waits; a gone page's state goes with its comments only to an artifact
//    that keeps none of its own, and ⌘K says an orphan has some;
//  - and the pure half: `readStatus`, `readLog`, `shortenLog`,
//    `actsWithStatus`, `readPageState`, `readStateFile`.
//
// Runs main's own artifacts.ts, bundled for node with a stand-in for
// electron, against a vault it makes in a temporary directory.
//
//   node checks/artifact-actions.mjs
import { build } from 'esbuild'
import { existsSync, readFileSync } from 'node:fs'
import { link, mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-artifact-actions-')))
const vault = join(work, 'Vault')
const other = join(work, 'OtherVault')
const third = join(work, 'ThirdVault')
const outside = join(work, 'elsewhere')
const PAGES = ['plan', 'quiet', 'two', 'rate', 'race', 'cut', 'short', 'full', 'bad', 'linked', 'hard', 'folder', 'away', 'keep', 'twice', 'nonsense', 'slink', 'shard', 'forget', 'gone', 'empty', 'own', 'gone2']
for (const d of ['garden', 'notes', '.claude', '.lanes/actions/garden']) await mkdir(join(vault, d), { recursive: true })
for (const p of PAGES) await writeFile(join(vault, `garden/${p}.html`), `<title>${p}</title>`)
await writeFile(join(vault, 'notes/a.md'), '# A\n')
await writeFile(join(vault, '.claude/x.html'), '<p>x</p>')
await writeFile(join(vault, '.lanes/x.html'), '<p>x</p>')
await mkdir(outside, { recursive: true })
await writeFile(join(outside, 'target.txt'), 'not yours\n')
// A second vault whose `.lanes` is a link out of it.
await mkdir(join(other, 'garden'), { recursive: true })
await writeFile(join(other, 'garden/plan.html'), '<title>Plan</title>')
await symlink(outside, join(other, '.lanes'))
// A third whose `.lanes` is its own, but whose `.lanes/actions/garden` leads out.
await mkdir(join(third, 'garden'), { recursive: true })
await mkdir(join(third, '.lanes/actions'), { recursive: true })
await writeFile(join(third, 'garden/plan.html'), '<title>Plan</title>')
await mkdir(join(outside, 'garden'), { recursive: true })
await symlink(join(outside, 'garden'), join(third, '.lanes/actions/garden'))

let pass = 0
let fail = 0
const j = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'string' ? x.replaceAll('\0', '\\0') : x))
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}
const same = (name, got, want) => ok(name, j(got) === j(want), `got  ${j(got)}\n       want ${j(want)}`)

let M = null
try {
  await build({
    stdin: {
      contents:
        "export * from './src/main/artifacts.ts'\nexport { setVault } from './src/main/config.ts'\nexport * as S from './src/shared/artifacts.ts'\n",
      resolveDir: root,
      loader: 'ts'
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: join(work, 'artifacts.mjs'),
    logLevel: 'silent',
    plugins: [
      {
        name: 'electron',
        setup(b) {
          b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
          // Asked, never run: what main opens as text is a command written down.
          b.onResolve({ filter: /^(node:)?child_process$/ }, () => ({ path: 'child_process', namespace: 'exec-stand-in' }))
          b.onLoad({ filter: /.*/, namespace: 'exec-stand-in' }, () => ({
            contents: "const ran = (globalThis.__exec ??= [])\nexport const execFile = (cmd, args, cb) => { ran.push([cmd, ...args]); cb?.(null, '', '') }\n",
            loader: 'js'
          }))
          b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
            contents: 'export const shell = {}\nexport const app = {}\nexport const protocol = { registerSchemesAsPrivileged() {}, handle() {} }\n',
            loader: 'js'
          }))
        }
      }
    ]
  })
  M = await import(pathToFileURL(join(work, 'artifacts.mjs')).href)
} catch (err) {
  ok('main/artifacts.ts bundles', false, String(err?.message ?? err).split('\n')[0])
}
if (M && typeof M.actOnArtifact !== 'function') {
  ok('artifacts.ts writes acts down (actOnArtifact)', false, j(typeof M.actOnArtifact))
  M = null
}

if (M) {
  const { actOnArtifact, setVault, S } = M
  setVault(vault)
  const log = (rel, v = vault) => join(v, '.lanes', 'actions', `${rel}.jsonl`)
  const statusFile = (rel) => join(vault, '.lanes', 'actions', `${rel}.status.json`)
  const shown = (rel) => [S.artifactUrl(rel)]
  const act = (rel, intent, frames = shown(rel)) => actOnArtifact(rel, typeof intent === 'string' ? intent : JSON.stringify(intent), frames)
  const lines = async (rel) => (await readFile(log(rel), 'utf8')).split('\n').slice(0, -1).map((l) => JSON.parse(l))
  const DONE = { action: 'done', item: 'bed:3', label: 'Water the beans' }

  /* ---------- the path rule ---------- */

  same('an artifact’s acts are at .lanes/actions/<path>.jsonl', S.actionsPathOf('garden/plan.html'), '.lanes/actions/garden/plan.html.jsonl')
  same('its reader’s status file beside it', S.statusPathOf('garden/plan.html'), '.lanes/actions/garden/plan.html.status.json')
  for (const p of [
    '',
    '.',
    '/',
    '../x.html',
    'garden/../../x.html',
    join(vault, 'garden/plan.html'),
    '~/x.html',
    'garden/plan.html\0.md',
    'notes/a.md',
    '.claude/x.html',
    '.lanes/x.html',
    '.lanes/actions/garden/plan.html.jsonl',
    'garden/missing.html'
  ]) {
    same(`actOnArtifact(${j(p)}) is refused`, await actOnArtifact(p, JSON.stringify(DONE), [S.artifactUrl(p)]), { ok: false, reason: 'refused' })
  }
  ok('nothing was made for any of them, not even a folder', !existsSync(join(vault, '.lanes/actions/garden/missing.html.jsonl')) && !existsSync(join(work, '.lanes')) && !existsSync(join(vault, '.lanes/actions/.lanes')) && !existsSync(join(vault, '.lanes/actions/notes')) && !existsSync(join(vault, '.lanes/actions/.claude')))

  /* ---------- the page the frame shows, and no other ---------- */

  for (const [what, frames] of [
    ['another page in the frame', shown('garden/two.html')],
    ['no frame at all', []],
    ['only the app’s page', ['http://localhost:5173/']]
  ]) {
    same(`an act for a page the frame does not show — ${what} — is refused`, await act('garden/plan.html', DONE, frames), { ok: false, reason: 'refused' })
  }
  ok('and nothing was written for it', !existsSync(log('garden/plan.html')))

  /* ---------- the intent ---------- */

  same('an intent that is no string: invalid', await actOnArtifact('garden/plan.html', DONE, shown('garden/plan.html')), { ok: false, reason: 'invalid' })
  same('an intent that is not JSON: invalid', await act('garden/plan.html', '{"action":"done",'), { ok: false, reason: 'invalid' })
  same('an intent over 4 KiB: too long', await act('garden/plan.html', ' '.repeat(4097)), { ok: false, reason: 'too-long' })
  same('a field it does not take: named', await act('garden/plan.html', { ...DONE, path: '../x' }), { ok: false, reason: 'invalid', field: 'path' })
  same('an item that would spell a path: named', await act('garden/plan.html', { action: 'done', item: '../../.claude/settings' }), {
    ok: false,
    reason: 'invalid',
    field: 'item'
  })
  ok('and nothing was written for any of them', !existsSync(log('garden/plan.html')))

  /* ---------- two acts, two lines ---------- */

  const first = await act('garden/plan.html', DONE)
  const second = await act('garden/plan.html', { action: 'decide', item: 'q:mulch', choice: 'Straw' })
  ok('an act is written down: ok, with an id and a time', first.ok === true && /^[0-9a-f]{12}$/.test(first.id ?? '') && typeof first.at === 'string', j(first))
  ok('a second, with an id of its own', second.ok === true && second.id !== first.id, j(second))
  const two = await lines('garden/plan.html')
  same('two acts are two lines, in order', two.map((l) => l.action), ['done', 'decide'])
  same('the first line, whole', two[0], { v: 1, id: first.id, at: first.at, artifact: 'garden/plan.html', ...DONE })
  same('the second line, whole', two[1], { v: 1, id: second.id, at: second.at, artifact: 'garden/plan.html', action: 'decide', item: 'q:mulch', choice: 'Straw' })
  ok('its time is main’s own, and now', Math.abs(Date.parse(first.at) - Date.now()) < 10_000 && new Date(first.at).toISOString() === first.at, first.at)
  ok('the file ends with its line’s end', readFileSync(log('garden/plan.html'), 'utf8').endsWith('}\n'))

  /* ---------- how they stand ---------- */

  const { artifactActs, openArtifactActs } = M
  if (typeof artifactActs !== 'function' || typeof openArtifactActs !== 'function') ok('artifacts.ts says how a page’s acts stand (artifactActs, openArtifactActs)', false)
  else {
    const stand = (rel, stamp = '', frames = shown(rel)) => artifactActs(rel, stamp, frames)
    const states = (r) => r?.acts?.map((a) => [a.item, a.state, a.say ?? null])
    same('for a page the frame does not show: nothing', await stand('garden/plan.html', '', shown('garden/two.html')), null)
    same('for no artifact: nothing', await stand('../x.html'), null)
    same('no log: no acts', await stand('garden/quiet.html'), { stamp: 'none', acts: [], total: 0, waiting: 0, unreadable: false })
    same('no log, asked again: nothing new', await stand('garden/quiet.html', 'none'), { stamp: 'none', same: true })
    ok('and nothing made for asking, not even a folder', !existsSync(log('garden/quiet.html')) && !existsSync(join(vault, '.lanes/actions/garden/quiet.html.status.json')))
    const at1 = await stand('garden/plan.html')
    same('every act, pending, with what it was about', states(at1), [['bed:3', 'pending', null], ['q:mulch', 'pending', null]])
    same('its ids and times as its lines have them', at1?.acts?.map((a) => [a.id, a.at, a.label ?? null]), [[first.id, first.at, 'Water the beans'], [second.id, second.at, null]])
    same('how many in all, how many waiting', [at1?.total, at1?.waiting, at1?.unreadable], [2, 2, false])
    same('asked again with its stamp: nothing new', await stand('garden/plan.html', at1?.stamp), { stamp: at1?.stamp, same: true })
    const STATUS = JSON.stringify({ v: 1, acts: { [first.id]: { state: 'applied', at: '2027-03-01T08:00:02Z', say: 'Watered.' }, abcdefabcdef: { state: 'applied' } } })
    await writeFile(statusFile('garden/plan.html'), STATUS)
    const at2 = await stand('garden/plan.html', at1?.stamp)
    ok('the status file written: a new stamp', typeof at2?.stamp === 'string' && at2.stamp !== at1?.stamp, j(at2?.stamp))
    same('each as its reader says, pending where it says nothing; an id not in the log, nothing', states(at2), [['bed:3', 'applied', 'Watered.'], ['q:mulch', 'pending', null]])
    same('one waiting of two', [at2?.total, at2?.waiting, at2?.unreadable], [2, 1, false])
    await act('garden/plan.html', { action: 'done', item: 'bed:11' })
    const at3 = await stand('garden/plan.html', at2?.stamp)
    same('an act since: a new stamp, and it is there, pending', [at3?.stamp !== at2?.stamp, at3?.total, at3?.waiting, states(at3)?.at(-1)], [true, 3, 2, ['bed:11', 'pending', null]])
    await writeFile(statusFile('garden/plan.html'), '{ "v": 1, oops')
    const at4 = await stand('garden/plan.html', at3?.stamp)
    same('a status file of nonsense: unreadable, every act pending', [at4?.unreadable, at4?.waiting, states(at4)?.map((x) => x[1])], [true, 3, ['pending', 'pending', 'pending']])
    ok('and the file as it was', readFileSync(statusFile('garden/plan.html'), 'utf8') === '{ "v": 1, oops')
    await rm(statusFile('garden/plan.html'))
    await writeFile(join(outside, 'plan-status.json'), STATUS)
    await symlink(join(outside, 'plan-status.json'), statusFile('garden/plan.html'))
    const at5 = await stand('garden/plan.html')
    same('a status file that is a link out: not read, unreadable', [at5?.unreadable, at5?.waiting], [true, 3])
    await rm(statusFile('garden/plan.html'))

    const ran = () => (globalThis.__exec ??= [])
    same('the log opened as text: the file main derives, with open -t', [await openArtifactActs('garden/plan.html'), ran()], [true, [['open', '-t', log('garden/plan.html')]]])
    same('a page with no log: nothing opened', [await openArtifactActs('garden/quiet.html'), ran().length], [false, 1])
    same('no artifact: nothing opened', [await openArtifactActs('../x.html'), await openArtifactActs('.lanes/actions/garden/plan.html.jsonl'), ran().length], [false, false, 1])
  }

  /* ---------- sixty a minute ---------- */

  const sixty = []
  for (let i = 0; i < 60; i += 1) sixty.push(await act('garden/rate.html', { action: 'done', item: `t${i}` }))
  ok('sixty in a minute are written', sixty.every((r) => r.ok), j(sixty.find((r) => !r.ok)))
  same('the sixty-first is too fast', await act('garden/rate.html', { action: 'done', item: 't60' }), { ok: false, reason: 'too-fast' })
  same('and is not written', (await lines('garden/rate.html')).length, 60)
  ok('while another artifact still acts', (await act('garden/two.html', DONE)).ok === true)

  /* ---------- twenty at once ---------- */

  const twenty = await Promise.all(Array.from({ length: 20 }, (_, i) => act('garden/race.html', { action: 'note', item: `n${i}`, text: `note ${i} `.repeat(40) })))
  ok('twenty at once are all written', twenty.every((r) => r.ok), j(twenty.find((r) => !r.ok)))
  const race = await lines('garden/race.html')
  same('twenty whole lines, none run into another', race.length, 20)
  same('in the order they were asked', race.map((l) => l.item), Array.from({ length: 20 }, (_, i) => `n${i}`))
  same('each with its own id', new Set(race.map((l) => l.id)).size, 20)

  /* ---------- a line cut short ---------- */

  await writeFile(log('garden/cut.html'), '{"v":1,"id":"aaaaaaaaaaaa","at":"x","artifact":"garden/cut.html","action":"do')
  const cut = await act('garden/cut.html', DONE)
  const cutRaw = readFileSync(log('garden/cut.html'), 'utf8').split('\n')
  ok('after a line cut short, the act is written', cut.ok === true, j(cut))
  same('on a line of its own', [cutRaw.length, JSON.parse(cutRaw[1]).id, cutRaw[2]], [3, cut.id, ''])

  /* ---------- at 1 MiB ---------- */

  const MiB = 1024 * 1024
  const id = (n) => n.toString(16).padStart(12, '0')
  const filler = (n) => `${JSON.stringify({ v: 1, id: id(n), at: '2027-03-01T08:00:00.000Z', artifact: 'garden/short.html', action: 'done', item: `t${n}`, label: 'x'.repeat(400) })}\n`
  // A log 20 bytes short of the cap, its last line one that is not Lanes'.
  const NOT_LANES = "a line that is not Lanes'"
  const fill = () => {
    let out = ''
    let n = 0
    while (out.length + filler(n).length + 600 <= MiB) out += filler(n++)
    const pad = MiB - 20 - out.length - NOT_LANES.length - 2
    return { raw: `${out}${NOT_LANES} ${'p'.repeat(pad)}\n`, count: n }
  }
  // And a reader that has settled every even line.
  const short = fill()
  ok('the log made is 20 bytes short of the cap', Buffer.byteLength(short.raw) === MiB - 20, String(Buffer.byteLength(short.raw)))
  await writeFile(log('garden/short.html'), short.raw)
  const settled = {}
  for (let n = 0; n < short.count; n += 2) settled[id(n)] = { state: n % 4 ? 'failed' : 'applied' }
  await writeFile(statusFile('garden/short.html'), JSON.stringify({ v: 1, acts: settled }))
  const shortened = await act('garden/short.html', DONE)
  ok('at the cap, the act is written', shortened.ok === true, j(shortened))
  const after = readFileSync(log('garden/short.html'), 'utf8').split('\n').slice(0, -1)
  const odd = Array.from({ length: short.count }, (_, n) => n).filter((n) => n % 2).map(id)
  const kept = after.map((l) => (l.startsWith('{') ? JSON.parse(l).id : l.slice(0, NOT_LANES.length)))
  const wanted = [...odd, NOT_LANES, shortened.id]
  ok(
    'what the reader settled went; the rest stayed, in order; the new line last',
    kept.join() === wanted.join(),
    `got ${kept.length} lines, ${j(kept.slice(-3))}; want ${wanted.length}, ${j(wanted.slice(-3))}`
  )
  ok('and the log is well under the cap', statSync(log('garden/short.html')) < MiB * 0.6, String(statSync(log('garden/short.html'))))
  ok('the status file as the reader left it', readFileSync(statusFile('garden/short.html'), 'utf8') === JSON.stringify({ v: 1, acts: settled }))

  const full = fill().raw
  await writeFile(log('garden/full.html'), full)
  same('at the cap with nothing settled: full', await act('garden/full.html', DONE), { ok: false, reason: 'full' })
  ok('and the log byte for byte as it was', readFileSync(log('garden/full.html'), 'utf8') === full)
  await writeFile(statusFile('garden/full.html'), JSON.stringify({ v: 1, acts: { [id(0)]: { state: 'pending' } } }))
  same('at the cap with a status that settles nothing: full', await act('garden/full.html', DONE), { ok: false, reason: 'full' })

  await writeFile(log('garden/bad.html'), full)
  const NONSENSE = '{ "v": 1, "acts": oops'
  await writeFile(statusFile('garden/bad.html'), NONSENSE)
  same('at the cap with a status file that does not read: full', await act('garden/bad.html', DONE), { ok: false, reason: 'full' })
  ok('the log as it was', readFileSync(log('garden/bad.html'), 'utf8') === full)
  ok('the status file as it was', readFileSync(statusFile('garden/bad.html'), 'utf8') === NONSENSE)
  const everything = Object.fromEntries(Array.from({ length: 4000 }, (_, n) => [id(n), { state: 'applied' }]))
  await writeFile(join(outside, 'status.json'), JSON.stringify({ v: 1, acts: everything }))
  await rm(statusFile('garden/bad.html'))
  await symlink(join(outside, 'status.json'), statusFile('garden/bad.html'))
  same('at the cap with a status file that is a link out: not read, full', await act('garden/bad.html', DONE), { ok: false, reason: 'full' })
  ok('the log as it was', readFileSync(log('garden/bad.html'), 'utf8') === full)

  /* ---------- links, second names, folders ---------- */

  await symlink(join(outside, 'target.txt'), log('garden/linked.html'))
  same('a log that is a link out: refused', await act('garden/linked.html', DONE), { ok: false, reason: 'refused' })
  ok('and nothing written where it leads', readFileSync(join(outside, 'target.txt'), 'utf8') === 'not yours\n')

  await link(join(outside, 'target.txt'), log('garden/hard.html'))
  same('a log that is a second name for a file elsewhere: refused', await act('garden/hard.html', DONE), { ok: false, reason: 'refused' })
  ok('and nothing written to that file', readFileSync(join(outside, 'target.txt'), 'utf8') === 'not yours\n')

  await mkdir(log('garden/folder.html'))
  same('a log that is a folder: refused', await act('garden/folder.html', DONE), { ok: false, reason: 'refused' })

  /* ---------- a page gone: its log stays ---------- */

  const { changeArtifactComments, reattachArtifactComments } = M
  const anchor = { selector: 'p', tag: 'p', quote: { exact: 'x', prefix: '', suffix: '' } }
  await changeArtifactComments('garden/away.html', { kind: 'add', text: 'left behind', anchor })
  await act('garden/away.html', DONE)
  const awayLog = readFileSync(log('garden/away.html'), 'utf8')
  await rm(join(vault, 'garden/away.html'))
  const moved = await reattachArtifactComments('garden/away.html', 'garden/two.html')
  ok('a gone page’s comments are attached to another artifact', moved.ok === true && moved.comments.some((c) => c.text === 'left behind'), j(moved))
  ok('and its log stays where it was, byte for byte', existsSync(log('garden/away.html')) && readFileSync(log('garden/away.html'), 'utf8') === awayLog)
  ok('the other artifact gains none of it', !readFileSync(log('garden/two.html'), 'utf8').includes('garden/away.html'))

  setVault(other)
  same('a .lanes linked out of the vault: refused', await act('garden/plan.html', DONE), { ok: false, reason: 'refused' })
  ok('and nothing made where it leads, not even a folder', !existsSync(join(outside, 'actions')))
  setVault(third)
  same('a folder under .lanes/actions linked out of the vault: refused', await act('garden/plan.html', DONE), { ok: false, reason: 'refused' })
  ok('and nothing made where it leads', !existsSync(join(outside, 'garden/plan.html.jsonl')))
  await writeFile(join(outside, 'garden/plan.html.jsonl'), `${JSON.stringify({ v: 1, id: 'cccccccccccc', at: 'x', artifact: 'garden/plan.html', action: 'done', item: 'secret' })}\n`)
  if (typeof M.artifactActs === 'function') {
    same('and how they stand there: no acts, nothing read', await M.artifactActs('garden/plan.html', '', shown('garden/plan.html')), { stamp: 'none', acts: [], total: 0, waiting: 0, unreadable: false })
  }
  await rm(join(outside, 'garden/plan.html.jsonl'))
  setVault(vault)

  /* ---------- what a page keeps ---------- */

  if (typeof M.setPageState !== 'function' || typeof M.getPageState !== 'function') {
    ok('a page keeps its own state (setPageState, getPageState)', false, j([typeof M.setPageState, typeof M.getPageState]))
  } else {
    const { setPageState, getPageState, pageStateInfo, resetPageState, flushPageStates } = M
    const kept = (rel, v = vault) => join(v, '.lanes', 'artifact-state', `${rel}.json`)
    const set = (rel, value, frames = shown(rel)) => setPageState(rel, typeof value === 'string' ? value : JSON.stringify(value), frames)
    const get = (rel, frames = shown(rel)) => getPageState(rel, frames)
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const fileState = (rel) => JSON.parse(readFileSync(kept(rel), 'utf8'))

    same('a page’s state is at .lanes/artifact-state/<path>.json', S.statePathOf('garden/plan.html'), '.lanes/artifact-state/garden/plan.html.json')
    for (const p of ['', '../x.html', join(vault, 'garden/keep.html'), 'garden/keep.html\0.md', 'notes/a.md', '.claude/x.html', '.lanes/x.html', 'garden/missing.html']) {
      same(`setPageState(${j(p)}) is refused`, await setPageState(p, '{"a":1}', [S.artifactUrl(p)]), { ok: false, reason: 'refused' })
      same(`getPageState(${j(p)}) is refused`, await getPageState(p, [S.artifactUrl(p)]), { ok: false, reason: 'refused' })
    }
    for (const [what, frames] of [
      ['another page in the frame', shown('garden/two.html')],
      ['no frame at all', []]
    ]) {
      same(`set for a page the frame does not show (${what}): refused`, await set('garden/keep.html', { a: 1 }, frames), { ok: false, reason: 'refused' })
      same(`get for a page the frame does not show (${what}): refused`, await get('garden/keep.html', frames), { ok: false, reason: 'refused' })
    }
    for (const [what, raw] of [
      ['an array', '[1,2]'],
      ['a string', '"week"'],
      ['null', 'null'],
      ['not JSON', '{view:'],
      ['not a string', { view: 'week' }]
    ]) {
      same(`set of ${what}: not-json`, await setPageState('garden/keep.html', raw, shown('garden/keep.html')), { ok: false, reason: 'not-json' })
    }
    same('set of 64 KiB and one: too-big', await set('garden/keep.html', JSON.stringify({ pad: 'p'.repeat(64 * 1024) })), { ok: false, reason: 'too-big' })
    await sleep(1200)
    ok('nothing refused was kept, not even a folder', !existsSync(join(vault, '.lanes/artifact-state')))

    // Kept, and given back.
    same('get before anything is kept: null', await get('garden/keep.html'), { ok: true, value: null })
    same('set of a plain object: ok', await set('garden/keep.html', { view: 'week', open: ['bed:3'] }), { ok: true })
    same('get while it waits: what was set', await get('garden/keep.html'), { ok: true, value: { view: 'week', open: ['bed:3'] } })
    same('its size while it waits', await pageStateInfo('garden/keep.html'), { bytes: JSON.stringify({ view: 'week', open: ['bed:3'] }).length })
    await sleep(1300)
    const written = existsSync(kept('garden/keep.html')) ? fileState('garden/keep.html') : null
    same('within a second it is written: v, the artifact, the state', written && { v: written.v, artifact: written.artifact, state: written.state }, { v: 1, artifact: 'garden/keep.html', state: { view: 'week', open: ['bed:3'] } })
    ok('with a time of main’s own', typeof written?.at === 'string' && !Number.isNaN(Date.parse(written.at)), j(written?.at))
    same('get once it is written', await get('garden/keep.html'), { ok: true, value: { view: 'week', open: ['bed:3'] } })

    // Two sets 100 ms apart: one write, the second's.
    await set('garden/twice.html', { n: 1 })
    await sleep(100)
    await set('garden/twice.html', { n: 2 })
    await sleep(500)
    ok('two sets 100 ms apart: nothing written before the second is up', !existsSync(kept('garden/twice.html')))
    await sleep(700)
    same('then one write, of the second', existsSync(kept('garden/twice.html')) ? fileState('garden/twice.html').state : null, { n: 2 })
    const was = await stat(kept('garden/twice.html'))
    same('the same value again: ok', await set('garden/twice.html', { n: 2 }), { ok: true })
    await sleep(1300)
    const now = await stat(kept('garden/twice.html'))
    ok('and nothing written', now.ino === was.ino && now.mtimeMs === was.mtimeMs, j([was.ino, now.ino]))

    // What waits, written at once before quitting.
    await set('garden/twice.html', { n: 3 })
    await flushPageStates()
    same('flushPageStates writes what waits, at once', fileState('garden/twice.html').state, { n: 3 })
    const index = readFileSync(join(root, 'src/main/index.ts'), 'utf8')
    const at = index.indexOf("app.on('before-quit'")
    ok('and Lanes holds quitting open for it', at !== -1 && index.slice(at, index.indexOf('\n})', at)).includes('flushPageStates()'))

    // A file of nonsense, a link, a second name: unreadable, and never written over.
    await mkdir(dirname(kept('garden/nonsense.html')), { recursive: true })
    await writeFile(kept('garden/nonsense.html'), 'my own notes, not Lanes’\n')
    same('a state file of nonsense: get says unreadable', await get('garden/nonsense.html'), { ok: false, reason: 'unreadable' })
    same('set says unreadable', await set('garden/nonsense.html', { a: 1 }), { ok: false, reason: 'unreadable' })
    same('its details say unreadable', await pageStateInfo('garden/nonsense.html'), 'unreadable')
    same('reset leaves it', await resetPageState('garden/nonsense.html'), false)
    await flushPageStates()
    await sleep(1200)
    same('and the file is as it was', readFileSync(kept('garden/nonsense.html'), 'utf8'), 'my own notes, not Lanes’\n')
    await writeFile(kept('garden/nonsense.html'), JSON.stringify({ v: 1, artifact: 'garden/nonsense.html', at: 'x', state: [1] }))
    same('a state file whose state is no plain object: unreadable', await get('garden/nonsense.html'), { ok: false, reason: 'unreadable' })
    await symlink(join(outside, 'target.txt'), kept('garden/slink.html'))
    same('a state file that is a link out: get says unreadable', await get('garden/slink.html'), { ok: false, reason: 'unreadable' })
    same('set says unreadable', await set('garden/slink.html', { a: 1 }), { ok: false, reason: 'unreadable' })
    same('reset leaves it', await resetPageState('garden/slink.html'), false)
    await link(join(outside, 'target.txt'), kept('garden/shard.html'))
    same('a state file that is a second name for a file elsewhere: unreadable', await get('garden/shard.html'), { ok: false, reason: 'unreadable' })
    same('set says unreadable', await set('garden/shard.html', { a: 1 }), { ok: false, reason: 'unreadable' })
    same('reset leaves it', await resetPageState('garden/shard.html'), false)
    await flushPageStates()
    ok('and nothing written where either leads', readFileSync(join(outside, 'target.txt'), 'utf8') === 'not yours\n')
    ok('nor taken away', existsSync(kept('garden/slink.html')) && existsSync(kept('garden/shard.html')))

    // Read up to 256 KiB: a small state padded past that does not read; padded to 200 KiB, it does.
    const padded = (n) => `${JSON.stringify({ v: 1, artifact: 'garden/keep.html', at: 'x', state: { view: 'week' } })}${' '.repeat(n)}`
    await writeFile(kept('garden/keep.html'), padded(300 * 1024))
    same('a state file past 256 KiB does not read', await get('garden/keep.html'), { ok: false, reason: 'unreadable' })
    await writeFile(kept('garden/keep.html'), padded(200 * 1024))
    same('one of 200 KiB does', await get('garden/keep.html'), { ok: true, value: { view: 'week' } })

    // Reset: the file, and what waits.
    await set('garden/forget.html', { a: 1 })
    await flushPageStates()
    same('reset of a kept state: done', await resetPageState('garden/forget.html'), true)
    ok('and its file is gone', !existsSync(kept('garden/forget.html')))
    same('its details say none', await pageStateInfo('garden/forget.html'), null)
    await set('garden/forget.html', { a: 2 })
    await resetPageState('garden/forget.html')
    await sleep(1300)
    ok('reset while a set waits: nothing written after', !existsSync(kept('garden/forget.html')))
    same('get after a reset: null', await get('garden/forget.html'), { ok: true, value: null })

    // A gone page's state goes with its comments — only to an artifact that keeps none.
    const { changeArtifactComments: comment, reattachArtifactComments: reattach, searchArtifactComments } = M
    const pin = { selector: 'p', tag: 'p', quote: { exact: 'x', prefix: '', suffix: '' } }
    await comment('garden/gone.html', { kind: 'add', text: 'carried', anchor: pin })
    await set('garden/gone.html', { view: 'month' })
    await flushPageStates()
    await rm(join(vault, 'garden/gone.html'))
    const hit = (await searchArtifactComments('carried')).find((h) => h.path === 'garden/gone.html')
    same('⌘K: an orphan says what its page kept', hit?.artifact, { id: hit?.artifact?.id, orphan: true, kept: true })
    ok('reattached to an artifact that keeps nothing', (await reattach('garden/gone.html', 'garden/empty.html')).ok === true)
    same('its state goes with them', existsSync(kept('garden/empty.html')) ? fileState('garden/empty.html') : null, existsSync(kept('garden/empty.html')) ? { ...fileState('garden/empty.html'), artifact: 'garden/empty.html', state: { view: 'month' } } : 'none')
    ok('and is gone from where it was', !existsSync(kept('garden/gone.html')))
    await comment('garden/gone2.html', { kind: 'add', text: 'stays', anchor: pin })
    await set('garden/gone2.html', { view: 'day' })
    await set('garden/own.html', { view: 'year' })
    await flushPageStates()
    await rm(join(vault, 'garden/gone2.html'))
    ok('reattached to an artifact that keeps its own', (await reattach('garden/gone2.html', 'garden/own.html')).ok === true)
    same('its own stays', fileState('garden/own.html').state, { view: 'year' })
    same('and the gone page’s stays where it was', existsSync(kept('garden/gone2.html')) ? fileState('garden/gone2.html').state : null, { view: 'day' })

    // Out of the vault: nothing made there.
    setVault(other)
    same('a .lanes linked out of the vault: set refused', await set('garden/plan.html', { a: 1 }), { ok: false, reason: 'refused' })
    same('get there: null, nothing read', await get('garden/plan.html'), { ok: true, value: null })
    await flushPageStates()
    ok('and nothing made where it leads', !existsSync(join(outside, 'artifact-state')))
    setVault(third)
    await mkdir(join(third, '.lanes/artifact-state'), { recursive: true })
    await mkdir(join(outside, 'kept'), { recursive: true })
    await writeFile(join(outside, 'kept/plan.html.json'), JSON.stringify({ v: 1, artifact: 'garden/plan.html', at: 'x', state: { secret: 1 } }))
    await symlink(join(outside, 'kept'), join(third, '.lanes/artifact-state/garden'))
    same('a folder under .lanes/artifact-state linked out: set refused', await set('garden/plan.html', { a: 1 }), { ok: false, reason: 'refused' })
    same('get there: null, nothing read', await get('garden/plan.html'), { ok: true, value: null })
    same('its details: none', await pageStateInfo('garden/plan.html'), null)
    await flushPageStates()
    same('and what is there is as it was', JSON.parse(readFileSync(join(outside, 'kept/plan.html.json'), 'utf8')).state, { secret: 1 })
    setVault(vault)
  }
}

/* ---------- the pure half ---------- */

let S = null
try {
  S = await import('../src/shared/artifacts.ts')
} catch (err) {
  ok('src/shared/artifacts.ts is there to ask', false, String(err?.message ?? err).split('\n')[0])
}
if (S && typeof S.readStatus === 'function' && typeof S.readLog === 'function') {
  const { readStatus, readLog, shortenLog, actsWithStatus } = S
  const asObject = (m) => (m instanceof Map ? Object.fromEntries(m) : m)
  const A = 'aaaaaaaaaaaa'
  const B = 'bbbbbbbbbbbb'
  same('readStatus: no file is no statuses', asObject(readStatus(null)), {})
  same('readStatus: each state, what it says, and when', asObject(readStatus(JSON.stringify({ v: 1, acts: { [A]: { state: 'applied', at: '2027-03-01T08:00:02Z', say: 'Ticked.' }, [B]: { state: 'skipped' } } }))), {
    [A]: { state: 'applied', say: 'Ticked.', settled: '2027-03-01T08:00:02Z' },
    [B]: { state: 'skipped' }
  })
  same('readStatus: a state not on the list is passed over', asObject(readStatus(JSON.stringify({ v: 1, acts: { [A]: { state: 'done' }, [B]: { state: 'failed' } } }))), {
    [B]: { state: 'failed' }
  })
  same('readStatus: an id Lanes would not mint is passed over', asObject(readStatus(JSON.stringify({ v: 1, acts: { '../x': { state: 'applied' }, [A]: { state: 'applied' } } }))), {
    [A]: { state: 'applied' }
  })
  const said = readStatus(JSON.stringify({ v: 1, acts: { [A]: { state: 'failed', say: `No such\ntask ‮${'x'.repeat(500)}`, at: 'y'.repeat(100) } } }))
  same('readStatus: what it says folded to one line, its direction marks dropped, cut to 200', said instanceof Map ? said.get(A).say : said, `No such task ${'x'.repeat(200 - 13)}`)
  same('readStatus: when, cut to 40', said instanceof Map ? said.get(A).settled.length : said, 40)
  for (const [what, raw] of [
    ['not JSON', '{ "v": 1, '],
    ['another version', JSON.stringify({ v: 2, acts: {} })],
    ['no acts', JSON.stringify({ v: 1 })],
    ['acts that are a list', JSON.stringify({ v: 1, acts: [] })],
    ['a list', '[]'],
    ['256 KiB and one', JSON.stringify({ v: 1, acts: {}, pad: 'p'.repeat(256 * 1024) })]
  ]) {
    same(`readStatus: ${what} is bad`, readStatus(raw), 'bad')
  }
  const line = (id, extra = {}) => `${JSON.stringify({ v: 1, id, at: '2027-03-01T08:00:00.000Z', artifact: 'a.html', action: 'done', item: 'x', ...extra })}\n`
  same('readLog: whole lines, in order; a last one still being written left', readLog(line(A, { label: 'L' }) + 'not Lanes’\n' + line(B) + line('cccccccccccc').slice(0, 20)), [
    { id: A, at: '2027-03-01T08:00:00.000Z', action: 'done', item: 'x', label: 'L' },
    { id: B, at: '2027-03-01T08:00:00.000Z', action: 'done', item: 'x' }
  ])
  same('readLog: a line of another version, or another action, passed over', readLog(line(A, { v: 2 }) + line(B, { action: 'archive' })), [])
  same('shortenLog: settled lines go, the rest stay, and a last line still being written', shortenLog(line(A) + 'odd\n' + line(B) + '{"v":1', new Map([[A, { state: 'applied' }]])), `odd\n${line(B)}{"v":1`)
  same('actsWithStatus: pending where the reader says nothing', actsWithStatus(readLog(line(A) + line(B)), new Map([[B, { state: 'applied', say: 'ok' }]])).map((a) => [a.id, a.state, a.say]), [
    [A, 'pending', undefined],
    [B, 'applied', 'ok']
  ])
  same('actsWithStatus: the newest 500 only', actsWithStatus(readLog(Array.from({ length: 600 }, (_, n) => line(n.toString(16).padStart(12, '0'))).join('')), new Map()).length, 500)
} else if (S) {
  ok('the action log is read (readStatus, readLog)', false)
}
if (S && typeof S.readPageState === 'function' && typeof S.readStateFile === 'function') {
  const { readPageState, readStateFile, stateFile } = S
  same('readPageState: a plain object, written again by main', readPageState('{ "view" : "week" }'), { ok: true, json: '{"view":"week"}' })
  for (const [what, raw, reason] of [
    ['an array', '[]', 'not-json'],
    ['a string', '"x"', 'not-json'],
    ['null', 'null', 'not-json'],
    ['a number', '4', 'not-json'],
    ['no string at all', { a: 1 }, 'not-json'],
    ['64 KiB and one', JSON.stringify({ p: 'p'.repeat(64 * 1024 - 8 + 1) }), 'too-big'],
    ['a thousand deep', `{"a":${'['.repeat(1000)}${']'.repeat(1000)}}`, 'not-json']
  ]) {
    same(`readPageState: ${what} is ${reason}`, readPageState(raw), { ok: false, reason })
  }
  same('readPageState: a hundred deep is kept', readPageState(`{"a":${'['.repeat(99)}${']'.repeat(99)}}`).ok, true)
  same('readPageState: brackets inside a string are no depth', readPageState(JSON.stringify({ a: '['.repeat(500) })).ok, true)
  same('readStateFile: reads what stateFile writes', readStateFile(stateFile('a.html', 'x', '{"a":1}')), '{"a":1}')
  for (const [what, raw] of [
    ['not JSON', 'nonsense'],
    ['another version', JSON.stringify({ v: 2, state: {} })],
    ['a state that is a list', JSON.stringify({ v: 1, state: [] })],
    ['no state', JSON.stringify({ v: 1 })],
    ['a state over 64 KiB', JSON.stringify({ v: 1, state: { p: 'p'.repeat(64 * 1024) } })]
  ]) {
    same(`readStateFile: ${what} is bad`, readStateFile(raw), 'bad')
  }
} else if (S) {
  ok('a page’s state is read (readPageState, readStateFile)', false)
}

function statSync(file) {
  return readFileSync(file).length
}

await rm(work, { recursive: true, force: true })
console.log(`artifact-actions: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
