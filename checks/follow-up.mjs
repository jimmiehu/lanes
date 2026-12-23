// AN ANSWER STAYS WHEN THE AGENTS COME BACK.
//
// Claude often sends agents, or a long command, off in the background and
// ends its turn with what it has so far. When one of them finishes, the CLI
// writes a `<task-notification>` into the conversation and runs a turn on it
// by itself — nobody typed anything, and on a real vault that happened 137
// times in three weeks, about two minutes after the answer as a rule.
//
// Lanes had begun no turn for it. Its words went into a fresh draft under the
// id the last answer already had (`a-<startedAt>`, unchanged since nothing was
// sent), and a patch with that id replaces the message: the answer on screen
// went, the follow-up's words stood in its place, and the next agent back
// took those away in turn. No spinner either, and the phone was never told the
// thread was busy. Read back from the transcript, all of it was one answer.
//
// Red before (on the old cli.ts): the first answer gone from the Mac's pane
// after the first agent came back; only the last follow-up's words left; no
// `started` for either follow-up; the live pane disagreeing with the
// transcript about what the answer said.
//
// Runs main's own `src/main/cli.ts`, bundled for node, against the stand-in
// `claude` (checks/stand-ins/claude-stub.mjs, `ok` mode, `[background ms…]`)
// writing a transcript as the CLI does. A Mac pane takes every event the way
// App.tsx's `step` does; a phone takes them the way the iPhone app does
// (AppModel.upsert by id, the thread read again from the Mac at every `done`).
// Writes only under a throwaway vault's own directory in ~/.claude/projects,
// and removes it after.
//
//   node checks/follow-up.mjs
import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-follow-up-')))
const vault = join(work, 'vault')
await mkdir(vault, { recursive: true })
const sessions = join(homedir(), '.claude', 'projects', vault.replace(/[^a-zA-Z0-9]/g, '-'))

const REPLY = 'Here is what I have so far: the beds face south.'
const BACK = 'Back from the background: reader {n} found the seed list.'

// The stand-in, in `ok` mode, keeping a transcript as the CLI does.
const claude = join(work, 'claude')
await writeFile(
  claude,
  `#!/bin/sh\nexport STUB_MODE=ok STUB_TRANSCRIPT=1 STUB_DELAY=60 STUB_IDLE=30000 LANES_VAULT=${JSON.stringify(vault)}\n` +
    `export STUB_REPLY=${JSON.stringify(REPLY)} STUB_FOLLOWUP=${JSON.stringify(BACK)}\n` +
    `exec node ${JSON.stringify(join(here, 'stand-ins', 'claude-stub.mjs'))} "$@"\n`
)
await chmod(claude, 0o755)
process.env.LANES_CLAUDE = claude

await build({
  stdin: {
    contents:
      "export * from './src/main/cli.ts'\nexport { setVault } from './src/main/config.ts'\n" +
      "export { loadThread } from './src/main/sessions.ts'\nexport { phoneEvent, phoneMessage } from './src/shared/link.ts'\n" +
      // The pane's own reducer, where there is one; the old inline one otherwise.
      "export * from './src/shared/patch.ts'\n",
    resolveDir: root,
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'cli.mjs'),
  logLevel: 'error',
  plugins: [
    {
      name: 'electron-stand-in',
      setup(b) {
        b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
        b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
          contents: `export const app = { getPath: () => ${JSON.stringify(work)} }`,
          loader: 'js'
        }))
      }
    },
    {
      // Run against an older tree that has no shared/patch.ts: App.tsx's inline step.
      name: 'old-patch',
      setup(b) {
        b.onResolve({ filter: /shared\/patch\.ts$/ }, async (a) => {
          const { existsSync } = await import('node:fs')
          return existsSync(join(root, 'src/shared/patch.ts')) ? undefined : { path: 'patch', namespace: 'old-patch' }
        })
        b.onLoad({ filter: /.*/, namespace: 'old-patch' }, () => ({
          contents:
            'export function applyPatch(messages, e) { const at = messages.findIndex((m) => m.id === e.messageId);' +
            ' return at === -1 ? [...messages, e.message] : messages.map((m, k) => (k === at ? e.message : m)) }',
          loader: 'js'
        }))
      }
    }
  ]
})
const { CliSession, setVault, loadThread, phoneEvent, phoneMessage, applyPatch } = await import(
  pathToFileURL(join(work, 'cli.mjs')).href
)
setVault(vault)

let pass = 0
let fail = 0
const ok = (name, got, want = true) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const said = (m) => (m.source ?? [m.text, ...m.blocks.filter((b) => b.kind === 'text').map((b) => b.text)].join('\n\n')).trim()
const count = (hay, needle) => hay.split(needle).length - 1

/* ---------- the readers ---------- */

/**
 * A thread, with a Mac pane and a phone reading it. The Mac takes every event
 * the way App.tsx's `step` does. The phone the way the iPhone app does:
 * AppModel.upsert by id, and at every `done` the thread read again from the
 * Mac — a Task of its own, so events go on landing while it is on the way,
 * and the list it brings back replaces the one on screen. `latency` is that
 * round trip.
 */
function thread(latency) {
  const id = randomUUID()
  const s = new CliSession({ sessionId: id, fresh: true, model: 'haiku', effort: 'mid', safety: 'standard' })
  const w = { id, s, mac: [], phone: [], events: [], lostOnMac: 0, lostOnPhone: 0, twiceOnPhone: 0, phoneLive: 0, reads: 0 }
  let macSeen = false
  let phoneSeen = false
  const look = () => {
    const macText = w.mac.filter((m) => m.role === 'claude').map(said).join('\n')
    if (macText.includes(REPLY)) macSeen = true
    else if (macSeen) w.lostOnMac += 1
    const all = w.phone.filter((m) => m.role === 'claude').map((m) => m.text).join('\n')
    if (all.includes(REPLY)) phoneSeen = true
    else if (phoneSeen) w.lostOnPhone += 1
    if (count(all, REPLY) > 1) w.twiceOnPhone += 1
  }
  s.on('event', (e) => {
    w.events.push(e)
    if (e.type === 'message') w.mac = [...w.mac, e.message]
    if (e.type === 'patch') w.mac = applyPatch(w.mac, e)
    const pe = phoneEvent(e)
    if (pe && (pe.type === 'message' || pe.type === 'patch')) {
      const at = w.phone.findIndex((m) => m.id === pe.message.id)
      if (at === -1) w.phone = [...w.phone, pe.message]
      else w.phone = w.phone.map((m, k) => (k === at ? pe.message : m))
      if (pe.type === 'patch' && /Back from the background/.test(pe.message.text)) w.phoneLive += 1
    }
    if (pe && pe.type === 'done') {
      w.reads += 1
      void (async () => {
        const snap = await loadThread(id)
        await sleep(latency)
        w.phone = (snap?.messages ?? []).map(phoneMessage)
        w.reads -= 1
        look()
      })()
    }
    look()
  })
  w.dones = () => w.events.filter((e) => e.type === 'done').length
  w.settled = () => until(() => w.reads === 0)
  return w
}

const until = async (pred, ms = 8000) => {
  for (let t = 0; t < ms && !pred(); t += 50) await sleep(50)
  return pred()
}

/* ---------- one question, two agents back after the answer ---------- */

const a = thread(150)
const s = a.s
a.s.send('Read the garden notes [background 800 1600]')
ok('the answer landed', await until(() => a.dones() >= 1))
const firstId = a.mac.find((m) => m.role === 'claude')?.id
ok('the answer is on the Mac', said(a.mac.find((m) => m.role === 'claude') ?? { blocks: [] }).includes(REPLY))
ok('the turn is over between the answer and the agents', s.working, false)
// An agent at work in the background says so with its parent's id: no turn of the thread's.
await sleep(560)
ok('an agent at work is not a turn: the thread stays free to write in', s.working, false)
ok('and no spinner for it', a.events.filter((e) => e.type === 'started').length, 1)

ok('both agents came back', await until(() => a.dones() >= 3, 10000))
await a.settled()

const claudeOnMac = a.mac.filter((m) => m.role === 'claude')
ok('the Mac never lost the answer', a.lostOnMac, 0)
ok('one answer on the Mac, not three', claudeOnMac.length, 1)
const text = claudeOnMac.map(said).join('\n')
ok('the answer is still there', text.includes(REPLY))
ok('the first agent is in it', text.includes(BACK.replace('{n}', '1')))
ok('the second agent is in it', text.includes(BACK.replace('{n}', '2')))
ok(
  'in the order they came',
  text.indexOf(REPLY) < text.indexOf(BACK.replace('{n}', '1')) &&
    text.indexOf(BACK.replace('{n}', '1')) < text.indexOf(BACK.replace('{n}', '2'))
)
ok('under the id it had', claudeOnMac[0]?.id, firstId)
ok('the tool rows of the first turn kept', claudeOnMac[0]?.blocks.filter((b) => b.kind === 'tool').length, 2)

// A spinner for each follow-up: `started` before its words, `done` after.
const kinds = a.events.filter((e) => ['started', 'done'].includes(e.type)).map((e) => e.type)
ok('a turn shown for each agent back', kinds, ['started', 'done', 'started', 'done', 'started', 'done'])
const firstBack = a.events.findIndex((e) => e.type === 'patch' && said(e.message).includes(BACK.replace('{n}', '1')))
const startedBefore = a.events.slice(0, firstBack).filter((e) => e.type === 'started').length
ok('the follow-up began as a turn before its words', startedBefore, 2)
ok('the answer reads as in progress while it goes on', a.events[firstBack]?.message?.meta ?? null, null)
ok('and done once it has', typeof claudeOnMac[0]?.meta === 'string' && claudeOnMac[0].meta.length > 0)

// The transcript, read again, says the same: one answer, the same words.
const snap = await loadThread(a.id)
const reread = snap?.messages ?? []
ok('the transcript has as many messages as the pane', reread.length, a.mac.length)
ok('and the same answer', reread.filter((m) => m.role === 'claude').map(said).join('\n'), text)

// The phone: never without the answer, never with it twice, the agents' words as they came.
ok('the phone never lost the answer', a.lostOnPhone, 0)
ok('the phone never showed it twice', a.twiceOnPhone, 0)
ok('the phone heard the follow-ups as they came', a.phoneLive >= 2)
ok('the phone ends on one answer', a.phone.filter((m) => m.role === 'claude').length, 1)
const onPhone = a.phone.map((m) => m.text).join('\n')
ok('with everything in it', [REPLY, BACK.replace('{n}', '1'), BACK.replace('{n}', '2')].every((x) => onPhone.includes(x)))

/* ---------- an agent back at once, while the phone is still reading ---------- */

// One that finished while Claude was still writing: the CLI runs its turn the
// moment the answer ends, before the phone has the thread back from the Mac.
const b = thread(400)
b.s.send('Look it up [background 30]')
ok('that answer landed, and the agent came back', await until(() => b.dones() >= 2))
await b.settled()
ok('the Mac kept the answer', b.lostOnMac, 0)
ok('the phone kept the answer while it read the thread', b.lostOnPhone, 0)
ok('and never showed it twice', b.twiceOnPhone, 0)
const endB = b.phone.map((m) => m.text).join('\n')
ok('the phone ends with both', endB.includes(REPLY) && endB.includes(BACK.replace('{n}', '1')))
b.s.kill()

/* ---------- the next question is an answer of its own ---------- */

s.send('And the paths?')
ok('the next answer landed', await until(() => a.dones() >= 4))
const answers = a.mac.filter((m) => m.role === 'claude')
ok('two answers now', answers.length, 2)
ok('the first one untouched', said(answers[0]) === text)
ok('the second under an id of its own', answers[1]?.id !== firstId)

// A follow-up after a Stop has no answer to go on in, and takes no one else's id.
s.send('Count the seeds [background 400]')
ok('a third answer', await until(() => a.dones() >= 5))
s.interrupt()
await sleep(900)
ok('no follow-up from a process that was stopped', a.dones(), 6)
ok('three answers, none lost', a.mac.filter((m) => m.role === 'claude').length, 3)

s.kill()
await sleep(200)
await rm(work, { recursive: true, force: true })
await rm(sessions, { recursive: true, force: true })
console.log(`follow-up: ${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
