// EVERY THREAD IS TOLD WHAT A PAGE IS HERE, AND HOW ONE IS OPENED.
//
// Asked in Lanes for something to look at, a thread published a page to
// claude.ai with the session's own artifact tool, answered with a link there,
// and said it could not open the pane: the pane draws an `.html` file of the
// vault, and nothing ever told the CLI so. Every thread's process is now
// started with `--append-system-prompt` and `PAGES_PROMPT`
// (src/shared/artifacts.ts), so the page is written as a file in the folder
// Claude runs in and linked where a click opens it.
//
// Holds that a new thread's process, one started again for a change of effort,
// and one on another safety with a tool denied each carry the flag once, its
// value the very words and not a flag swallowed, and `--disallowedTools` still
// after it; that the words are the same for every thread; and what they say:
// what Lanes draws and where, what "artifact" means here, how to link one, the
// web left out, and claude.ai not published to unless asked. And that the link
// they give as their example is one the pane opens, read by the window's own
// rule for a link (`fileAddress`, src/shared/blocks.ts): an `.html` path in
// the vault, outside any hidden folder.
//
// Runs main's own `src/main/cli.ts`, bundled for node, against a stand-in
// `claude` this writes into a temporary directory (LANES_CLAUDE), which notes
// the argv it is started with and answers every message `ok`. Spends no turns
// and writes nothing outside its temporary directory.
//
//   node checks/session-prompt.mjs
import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-session-prompt-')))
const vault = join(work, 'vault')
await mkdir(join(vault, 'garden'), { recursive: true })
const LOG = join(work, 'claude.log')
await writeFile(LOG, '')

/* ---------- the stand-in ---------- */

const STAND_IN = `#!/usr/bin/env node
const { appendFileSync } = require('node:fs')
const argv = process.argv.slice(2)
const flag = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null)
const session = flag('--session-id') ?? flag('--resume')
appendFileSync(${JSON.stringify(LOG)}, JSON.stringify({ pid: process.pid, session, argv }) + '\\n')
const out = (o) => process.stdout.write(JSON.stringify(o) + '\\n')
let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => {
  buf += c
  let nl
  while ((nl = buf.indexOf('\\n')) !== -1) {
    const line = buf.slice(0, nl)
    buf = buf.slice(nl + 1)
    if (!line.trim()) continue
    out({ type: 'assistant', parent_tool_use_id: null, message: { role: 'assistant', content: [{ type: 'text', text: 'ok' }] } })
    out({ type: 'result', subtype: 'success', duration_ms: 5 })
  }
})
process.stdin.on('end', () => process.exit(0))
// A stand-in nobody is talking to does not outlive the check.
setTimeout(() => process.exit(0), 30000).unref()
`
const claude = join(work, 'claude')
await writeFile(claude, STAND_IN)
await chmod(claude, 0o755)
process.env.LANES_CLAUDE = claude

/* ---------- main's own session, bundled ---------- */

await build({
  stdin: {
    // `export *`, so a name the code under test does not have is undefined
    // rather than a build that fails before anything is checked.
    contents: [
      "export * from './src/main/cli.ts'",
      "export { setVault } from './src/main/config.ts'",
      "export * as artifacts from './src/shared/artifacts.ts'",
      "export * as blocks from './src/shared/blocks.ts'"
    ].join('\n'),
    resolveDir: join(here, '..'),
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'cli.mjs'),
  logLevel: 'error',
  plugins: [
    {
      // cli.ts reaches state.ts through windows.ts, and state.ts takes `app`
      // from electron. Nothing here writes state; a userData under the
      // temporary directory makes sure of it.
      name: 'electron-stand-in',
      setup(b) {
        b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
        b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
          contents: `export const app = { getPath: () => ${JSON.stringify(work)} }`,
          loader: 'js'
        }))
      }
    }
  ]
})
const mod = await import(pathToFileURL(join(work, 'cli.mjs')).href)
const { CliSession, setVault, artifacts, blocks } = mod
setVault(vault)
const PROMPT = artifacts.PAGES_PROMPT

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

const sessions = []
/** A thread as the renderer would start one, and a send that waits for its turn to land. */
function chat(over = {}) {
  const s = new CliSession({ sessionId: randomUUID(), fresh: true, model: 'haiku', effort: 'mid', safety: 'guarded', ...over })
  s.turn = (text) =>
    new Promise((done) => {
      const t = setTimeout(() => done(false), 5000)
      const on = (e) => {
        if (e.type !== 'done') return
        s.off('event', on)
        clearTimeout(t)
        done(true)
      }
      s.on('event', on)
      s.send(text)
    })
  sessions.push(s)
  return s
}
const settle = (ms) => new Promise((r) => setTimeout(r, ms))

/** Every argv the stand-in was started with for one thread, in order. */
async function spawns(s) {
  return (await readFile(LOG, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((l) => l.session === s.sessionId)
    .map((l) => l.argv)
}
const FLAG = '--append-system-prompt'
/** How many times the flag is given, and what follows it each time. */
const given = (argv) => argv.flatMap((a, i) => (a === FLAG ? [argv[i + 1] ?? null] : []))

/* ---------- the words ---------- */

ok('there are words to append', typeof PROMPT === 'string' && PROMPT.trim().length > 0, true)
const words = typeof PROMPT === 'string' ? PROMPT : ''
ok('they are short', words.length > 0 && words.length < 2000, true)
ok('they say Lanes draws an .html file of this folder', /Lanes draws any \.html file in this folder/.test(words), true)
ok('they say what "artifact" means in Lanes', /In Lanes, an "artifact" means such a file/.test(words), true)
ok('they say to write it with the file tools, here', /make it an \.html file in this folder/.test(words) && /file tools/.test(words), true)
ok('they say a hidden folder is not drawn', /folder whose name starts with a dot/.test(words), true)
ok('they say to load nothing from the web', /Load nothing from the web/.test(words), true)
ok('they say to link it in the reply', /link it with a markdown link to its path in this folder/.test(words), true)
ok('they say not to publish to claude.ai unless asked', /Do not publish it to claude\.ai/.test(words) && /unless the person asks/.test(words), true)
ok('they say how to bring a claude.ai page in', /save it as an \.html file in this folder/.test(words), true)
ok('they say how to write a phone version', /phone version beside it/.test(words) && /\.mobile before \.html/.test(words), true)
ok('they say where Lanes keeps the phone rules', /Read \.lanes\/mobile-pages\.md in this folder first/.test(words), true)
ok('they name nobody\'s vault', words.includes(vault) || words.includes('/Users/'), false)

// The example is a link the pane opens: read the way the window reads a link
// in a reply, it is a page, not a note, relative to the vault and in no hidden
// folder (`artifactPath` refuses those).
const example = /\[[^\]]+\]\(([^)\s]+)\)/.exec(words)?.[1] ?? null
const local = example ? blocks.fileAddress(example) : null
ok('the example link is a file in the vault', Boolean(local) && !local.path.startsWith('/'), true)
ok('the example link is a page the pane opens', Boolean(local) && !local.note && artifacts.isArtifactPath(local.path), true)
ok('the example link is in no hidden folder', Boolean(local) && local.path.split('/').every((seg) => seg && !seg.startsWith('.')), true)

/* ---------- every process a thread starts ---------- */
{
  const s = chat()
  ok('a new thread\'s first turn lands', await s.turn('Draw the bed plan'), true)
  const [first] = await spawns(s)
  ok('a new thread is started with the words, once', first ? given(first) : null, [PROMPT])

  // A change of effort is a process-level flag: the idle process goes, and the
  // next message starts another.
  s.configure({ effort: 'high' })
  await settle(300)
  ok('the next turn lands', await s.turn('And the borders'), true)
  const all = await spawns(s)
  ok('a change of effort starts the thread again', all.length, 2)
  ok('and the process it starts has the words too, once', all[1] ? given(all[1]) : null, [PROMPT])
}
{
  const s = chat({ safety: 'autonomous', effort: 'max', deny: ['Bash'] })
  ok('a thread on another safety lands', await s.turn('Lay out the kitchen'), true)
  const [argv] = await spawns(s)
  ok('another thread is started with the same words, once', argv ? given(argv) : null, [PROMPT])
  const at = argv ? argv.indexOf('--disallowedTools') : -1
  ok('a denied tool is still denied, after them', Boolean(argv) && at > argv.indexOf(FLAG) ? argv[at + 1] : null, 'Bash')
}

for (const s of sessions) s.kill()
await settle(200)
await rm(work, { recursive: true, force: true })
console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
