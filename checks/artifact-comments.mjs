// AN ARTIFACT'S COMMENTS ARE KEPT BY MAIN, AND ONLY WHERE MAIN SAYS.
//
// A comment on an artifact is not written into its page: main keeps it in one
// vault-wide folder, `.lanes/comments/<the artifact's path>.json` — the path
// derived by main from an artifact path `artifactPath` allowed, never handed
// in (src/main/artifacts.ts). Here:
//
//  - the path rule: an artifact's comments live at `.lanes/comments/<path>.json`;
//    asked for anything that is no artifact — the vault, `..`, an absolute
//    path, a NUL, a note, a page in `.claude/` or `.lanes/`, a page that is not
//    there — main answers nothing and writes nothing;
//  - each op: add (an id minted by main, open, the anchor as the agent gave it,
//    every string cut to length, a line break a space), edit, send (a thread's
//    id, and when), resolve (out of the file); an op of the wrong shape, or on
//    a comment that is not there, changes nothing;
//  - a file that does not read as a sidecar — not JSON, or JSON of another
//    shape — is never written over: it is said to be unreadable, and every op
//    on it is refused with the file byte for byte as it was;
//  - ops sent at once land one after another, none lost;
//  - a `.lanes` that is a link out of the vault is not written through;
//  - ⌘K's COMMENTS: every artifact's comments, matched by their words, what
//    they are about and their page, a comment whose page is gone listed and
//    marked an orphan; and *attach to the open artifact*: an orphan's comments
//    join an artifact's, ids kept where free, its file gone — refused from a
//    page that is still there, in a hidden folder, to no artifact, or onto a
//    file that does not read;
//  - `reviewArtifactPrompt`, the pass's prompt: the page a local HTML file in
//    this folder, to edit with the file tools, not a claude.ai artifact, and
//    no other "artifact" in it; every comment by its id, its words, its
//    selector and what is there; the file and nothing else; the
//    comments' folder not to be touched; each id answered, one not handled
//    left with its reason;
//  - and the pure half: `readCommentOp`, `findQuote` choosing between repeats
//    by what is around them.
//
// Runs main's own artifacts.ts, bundled for node with a stand-in for
// electron, against a vault it makes in a temporary directory.
//
//   node checks/artifact-comments.mjs
import { build } from 'esbuild'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-artifact-comments-')))
const vault = join(work, 'Vault')
const other = join(work, 'OtherVault')
const outside = join(work, 'elsewhere')
for (const d of ['garden', 'notes', '.claude', '.lanes/comments/garden']) await mkdir(join(vault, d), { recursive: true })
await mkdir(join(other, 'garden'), { recursive: true })
await mkdir(outside, { recursive: true })
await writeFile(join(vault, 'garden/plan.html'), '<title>Plan</title><p>crop rotation</p>')
await writeFile(join(vault, 'garden/bad.html'), '<title>Bad</title>')
await writeFile(join(vault, 'garden/odd.html'), '<title>Odd</title>')
await writeFile(join(vault, 'garden/race.html'), '<title>Race</title>')
await writeFile(join(vault, 'notes/a.md'), '# A\n')
await writeFile(join(vault, '.claude/x.html'), '<p>x</p>')
const BAD = '{ "version": 1, "comments": [ oops'
const ODD = JSON.stringify({ version: 1, comments: [{ id: 'abcdef', text: 'no anchor', at: 1, status: 'open' }] })
await writeFile(join(vault, '.lanes/comments/garden/bad.html.json'), BAD)
await writeFile(join(vault, '.lanes/comments/garden/odd.html.json'), ODD)
// A second vault whose `.lanes` is a link out of it.
await writeFile(join(other, 'garden/plan.html'), '<title>Plan</title>')
await symlink(outside, join(other, '.lanes'))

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
if (M && (typeof M.artifactComments !== 'function' || typeof M.changeArtifactComments !== 'function')) {
  ok('artifacts.ts keeps comments (artifactComments, changeArtifactComments)', false, j([typeof M.artifactComments, typeof M.changeArtifactComments]))
  M = null
}

if (M) {
  const { artifactComments, changeArtifactComments, setVault, S } = M
  setVault(vault)
  const sidecar = (rel) => join(vault, '.lanes', 'comments', `${rel}.json`)
  const onDisk = async (rel) => JSON.parse(await readFile(sidecar(rel), 'utf8'))
  const anchor = {
    selector: '#beds > p:nth-of-type(2)',
    tag: 'P',
    quote: { exact: 'crop rotation', prefix: 'The plan rests on ', suffix: ' as its frame.' }
  }

  /* ---------- the path rule ---------- */

  same('an artifact’s comments are at .lanes/comments/<path>.json', S.sidecarPathOf('garden/plan.html'), '.lanes/comments/garden/plan.html.json')
  same('none yet: an empty list, nothing written', await artifactComments('garden/plan.html'), { ok: true, comments: [] })
  ok('and no file made by asking', !existsSync(sidecar('garden/plan.html')))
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
    '.lanes/comments/garden/bad.html.json',
    'garden/missing.html'
  ]) {
    same(`artifactComments(${j(p)}) is nothing`, await artifactComments(p), null)
    same(`changeArtifactComments(${j(p)}) is refused`, await changeArtifactComments(p, { kind: 'add', text: 'x', anchor }), {
      ok: false,
      reason: 'refused'
    })
  }
  ok('nothing was written for any of them', !existsSync(join(vault, '.lanes/comments/garden/missing.html.json')) && !existsSync(join(work, '.lanes')))

  /* ---------- each op ---------- */

  const added = await changeArtifactComments('garden/plan.html', { kind: 'add', text: '  define this\nbefore first use?  ', anchor })
  const c = added.comments?.[0]
  ok('add: written', added.ok === true && added.comments.length === 1, j(added))
  ok('add: an id minted by main', typeof c?.id === 'string' && /^[a-z0-9]{6,32}$/.test(c.id), j(c?.id))
  same('add: its words, trimmed, a line break a space', c?.text, 'define this before first use?')
  same('add: open, not sent', [c?.status, c?.sent], ['open', null])
  same('add: the anchor as given, its tag lowercased', c?.anchor, { ...anchor, tag: 'p' })
  const disk = await onDisk('garden/plan.html')
  same('on disk: version 1, the artifact, the comment', [disk.version, disk.artifact, disk.comments.length, disk.comments[0].id], [1, 'garden/plan.html', 1, c?.id])
  const long = 'x'.repeat(9000)
  const capped = await changeArtifactComments('garden/plan.html', {
    kind: 'add',
    text: long,
    anchor: { selector: long, tag: 'div', quote: { exact: long, prefix: long, suffix: long } }
  })
  const k = capped.comments?.[1]
  same('add: every string cut to length', [k?.text.length, k?.anchor.selector.length, k?.anchor.quote.exact.length, k?.anchor.quote.prefix.length, k?.anchor.quote.suffix.length], [4000, 600, 2000, 32, 32])
  for (const [what, op] of [
    ['no words', { kind: 'add', text: '   ', anchor }],
    ['no anchor', { kind: 'add', text: 'x' }],
    ['an anchor of the wrong shape', { kind: 'add', text: 'x', anchor: { selector: 1, tag: 'p', quote: anchor.quote } }],
    ['a tag that is no tag', { kind: 'add', text: 'x', anchor: { ...anchor, tag: 'p onclick=x' } }],
    ['an unknown op', { kind: 'write', path: '.claude/settings.json', text: '{}' }],
    ['an edit with no id', { kind: 'edit', text: 'x' }],
    ['an edit with an id that is no id', { kind: 'edit', id: '../x', text: 'x' }],
    ['a send to a thread that is no thread', { kind: 'send', id: c?.id, thread: '../x' }],
    ['nothing at all', null]
  ]) {
    const before = readFileSync(sidecar('garden/plan.html'), 'utf8')
    same(`refused: ${what}`, await changeArtifactComments('garden/plan.html', op), { ok: false, reason: 'refused' })
    ok(`and nothing changed: ${what}`, readFileSync(sidecar('garden/plan.html'), 'utf8') === before)
  }
  same('an edit of a comment that is not there changes nothing', await changeArtifactComments('garden/plan.html', { kind: 'edit', id: 'aaaaaaaaaaaa', text: 'x' }), { ok: false, reason: 'gone' })

  const edited = await changeArtifactComments('garden/plan.html', { kind: 'edit', id: c.id, text: 'define it first' })
  same('edit: new words, the rest as it was', edited.comments?.[0], { ...c, text: 'define it first' })
  const thread = '6f1c2a40-7a3b-4e8e-9b1a-2f6c1d9e0a11'
  const before = Date.now()
  const sent = await changeArtifactComments('garden/plan.html', { kind: 'send', id: c.id, thread })
  const s0 = sent.comments?.[0]
  ok('send: sent, to that thread, and when', s0?.status === 'sent' && s0.sent?.thread === thread && s0.sent.at >= before, j(s0))
  const resolved = await changeArtifactComments('garden/plan.html', { kind: 'resolve', id: c.id })
  ok('resolve: out of the file', resolved.ok && !resolved.comments.some((x) => x.id === c.id) && resolved.comments.length === 1, j(resolved))
  same('and so on disk', (await onDisk('garden/plan.html')).comments.map((x) => x.id), [k.id])
  same('read back, as written', await artifactComments('garden/plan.html'), resolved)

  /* ---------- a file that does not read is left alone ---------- */

  for (const [rel, text] of [['garden/bad.html', BAD], ['garden/odd.html', ODD]]) {
    same(`${rel}: unreadable`, await artifactComments(rel), { ok: false, reason: 'unreadable' })
    for (const op of [{ kind: 'add', text: 'x', anchor }, { kind: 'resolve', id: 'abcdef' }]) {
      same(`${rel}: ${op.kind} refused as unreadable`, await changeArtifactComments(rel, op), { ok: false, reason: 'unreadable' })
    }
    ok(`${rel}: the file is byte for byte as it was`, readFileSync(sidecar(rel), 'utf8') === text)
  }

  /* ---------- at once, in turn ---------- */

  const many = await Promise.all(
    Array.from({ length: 8 }, (_, i) => changeArtifactComments('garden/race.html', { kind: 'add', text: `comment ${i}`, anchor }))
  )
  same('eight at once: all eight kept, in the order sent', (await onDisk('garden/race.html')).comments.map((x) => x.text), Array.from({ length: 8 }, (_, i) => `comment ${i}`))
  ok('each answered with what was there after it', many.every((m, i) => m.ok && m.comments.length === i + 1))

  /* ---------- a .lanes that leads out of the vault ---------- */

  setVault(other)
  same('a .lanes linked out of the vault: refused', await changeArtifactComments('garden/plan.html', { kind: 'add', text: 'x', anchor }), {
    ok: false,
    reason: 'refused'
  })
  ok('and nothing made where it leads, not even a folder', !existsSync(join(outside, 'comments')))
  setVault(vault)

  /* ---------- ⌘K, and orphans ---------- */

  const hasSearch = typeof M.searchArtifactComments === 'function' && typeof M.reattachArtifactComments === 'function'
  ok('artifacts.ts lists every comment and reattaches an orphan’s', hasSearch)
  if (hasSearch) {
    const { searchArtifactComments, reattachArtifactComments } = M
    // A page with comments, then the page gone from under them.
    await writeFile(join(vault, 'garden/gone.html'), '<title>Gone page</title>')
    await changeArtifactComments('garden/gone.html', { kind: 'add', text: 'left behind', anchor })
    await changeArtifactComments('garden/gone.html', { kind: 'add', text: 'left behind too', anchor })
    await rm(join(vault, 'garden/gone.html'))
    const all = await searchArtifactComments('')
    const of = (path) => all.filter((h) => h.path === path)
    ok('every comment listed with nothing typed', of('garden/plan.html').length === 1 && of('garden/race.html').length === 8, j(all.map((h) => h.path)))
    const live = of('garden/plan.html')[0]
    // The one left on the plan is the comment written long, above: what it is about is a line, cut.
    same('a live one: its page’s title, what it is about in a line, not an orphan', [live?.title, live?.anchor?.length, live?.artifact?.orphan], ['Plan', 80, false])
    ok('an orphan: listed, and marked', of('garden/gone.html').length === 2 && of('garden/gone.html').every((h) => h.artifact?.orphan === true))
    ok('an unreadable file lists nothing', of('garden/bad.html').length === 0 && of('garden/odd.html').length === 0)
    same('typed: the one whose words match', (await searchArtifactComments('left behind too')).map((h) => h.text)[0], 'left behind too')
    same('typed: by its page’s title too', new Set((await searchArtifactComments('gone page')).map((h) => h.path)), new Set(['garden/gone.html']))

    for (const [what, from, to] of [
      ['from a page still there', 'garden/plan.html', 'garden/race.html'],
      ['from a hidden folder', '.claude/x.html', 'garden/plan.html'],
      ['from a note', 'notes/a.md', 'garden/plan.html'],
      ['from outside the vault', '../x.html', 'garden/plan.html'],
      ['to no artifact', 'garden/gone.html', 'garden/nothing.html'],
      ['to a note', 'garden/gone.html', 'notes/a.md']
    ]) {
      same(`reattach refused: ${what}`, await reattachArtifactComments(from, to), { ok: false, reason: 'refused' })
    }
    ok('and the orphan is where it was', existsSync(sidecar('garden/gone.html')))
    same('reattach onto a file that does not read: refused', await reattachArtifactComments('garden/gone.html', 'garden/bad.html'), { ok: false, reason: 'unreadable' })
    ok('the unreadable file byte for byte as it was', readFileSync(sidecar('garden/bad.html'), 'utf8') === BAD)
    same('reattach from a path with nothing kept: nothing to attach', await reattachArtifactComments('garden/never.html', 'garden/plan.html'), { ok: false, reason: 'gone' })
    // An id the target already has is minted again; the rest keep theirs.
    const target = await artifactComments('garden/plan.html')
    const gone = JSON.parse(readFileSync(sidecar('garden/gone.html'), 'utf8'))
    gone.comments[1].id = target.comments[0].id
    await writeFile(sidecar('garden/gone.html'), JSON.stringify(gone))
    const merged = await reattachArtifactComments('garden/gone.html', 'garden/plan.html')
    ok('reattached: both orphans now the page’s, after its own', merged.ok && merged.comments.map((c) => c.text).join('|') === `${target.comments[0].text}|left behind|left behind too`, j(merged))
    ok('an id kept where it was free', merged.comments[1]?.id === gone.comments[0].id)
    ok('an id that was taken, minted again', merged.comments[2]?.id !== target.comments[0].id && /^[a-z0-9]{6,32}$/.test(merged.comments[2]?.id ?? ''))
    ok('the orphan’s file is gone', !existsSync(sidecar('garden/gone.html')))
    ok('and it is listed no more', (await searchArtifactComments('')).every((h) => h.path !== 'garden/gone.html'))
  }

  /* ---------- the pass's prompt ---------- */

  if (typeof S.reviewArtifactPrompt !== 'function') ok('shared/artifacts.ts makes the pass’s prompt (reviewArtifactPrompt)', false)
  else {
    const list = [
      { id: 'aa11bb22cc33', at: 1, text: 'define this', anchor: { selector: '#beds > p:nth-of-type(1)', tag: 'p', quote: { exact: 'crop  rotation', prefix: '', suffix: '' } }, status: 'open', sent: null },
      { id: 'dd44ee55ff66', at: 2, text: 'which three?', anchor: { selector: 'img.hero', tag: 'img', quote: { exact: '', prefix: '', suffix: '' } }, status: 'open', sent: null }
    ]
    const prompt = S.reviewArtifactPrompt('garden/plan.html', 'Bed plan', list)
    ok('it names the file and the page', prompt.includes('`garden/plan.html`') && prompt.includes('“Bed plan”'))
    // Said plainly to be a file in the folder Claude runs in, changed with
    // its file tools — and not one of claude.ai's artifacts, which a session
    // may hold a tool for: a pass read as one asked that tool, and left the
    // file unopened. The one "artifact" in it is that "claude.ai artifact".
    ok('it says the page is an HTML file in this folder', prompt.includes('`garden/plan.html` — “Bed plan”, an HTML file in this folder.'), prompt)
    ok('a local file, edited in place with the file tools', prompt.includes('It is a local file: read it and edit it in place with the file tools'))
    ok('and not a claude.ai artifact', prompt.includes('It is not a claude.ai artifact.'))
    ok('it never says "artifact" otherwise', !/artifact/i.test(prompt.replaceAll('claude.ai artifact', '')), prompt)
    ok('every comment by its id, its words, its selector and what is there', prompt.includes('- [aa11bb22cc33] “define this” — at `#beds > p:nth-of-type(1)`, on “crop rotation”'), prompt)
    ok('an element with no text is said to be one', prompt.includes('- [dd44ee55ff66] “which three?” — at `img.hero` (a <img> with no text)'))
    ok('the file and nothing else', prompt.includes('Change `garden/plan.html` and nothing else.'))
    ok('the comments’ folder is not to be touched', prompt.includes('`.lanes/comments/`: do not edit that folder'))
    ok('each id answered', prompt.includes('say what you did with each comment, by its id'))
    ok('one not handled stays, its reason said', prompt.includes('If you cannot handle one, leave the page as it is for it, and say why here.'))
    ok('counted', prompt.includes('There are 2.') && S.reviewArtifactPrompt('x.html', 'X', list.slice(0, 1)).includes('There is one.'))
  }

  /* ---------- the pure half ---------- */

  const { findQuote, readCommentOp } = S
  const hay = 'Rotation: the crop rotation plan. Later, crop rotation again, then crop rotation once more.'
  const at = (exact, prefix, suffix) => findQuote(hay, { exact, prefix, suffix })
  same('a quote found where it is', at('crop rotation', 'the ', ' plan'), hay.indexOf('crop rotation'))
  same('between repeats, the one whose words around it agree', at('crop rotation', 'Later, ', ' again'), hay.indexOf('crop rotation', 20))
  same('and the third', at('crop rotation', 'then ', ' once'), hay.lastIndexOf('crop rotation'))
  same('with nothing around it, the first', at('crop rotation', '', ''), hay.indexOf('crop rotation'))
  same('words that are not there: -1', at('compost', '', ''), -1)
  same('no words: -1', at('', 'x', 'y'), -1)
  same('readCommentOp: a send', readCommentOp({ kind: 'send', id: 'abcdef12', thread, extra: 1 }), { kind: 'send', id: 'abcdef12', thread })
  same('readCommentOp: a resolve', readCommentOp({ kind: 'resolve', id: 'abcdef12' }), { kind: 'resolve', id: 'abcdef12' })
}

await rm(work, { recursive: true, force: true })
console.log(`artifact-comments: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
