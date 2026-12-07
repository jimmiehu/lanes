// THREADS THAT LIVE SOMEWHERE ELSE TOO — READ OFF THE CLI'S OWN WORDS.
//
// A session started on the phone into the vault is run by the Claude app on
// this Mac and saved where the vault's threads are. src/shared/elsewhere.ts
// reads what the CLI leaves about it, and src/main/sessions.ts keeps it with
// each thread. This holds them to it:
//
//   - a transcript's `bridge-session` lines name its claude.ai session: the
//     last id written, in the form its page takes (`cse_…` is shown as
//     `session_…`), kept when the session let go since, and nothing for a
//     line whose id is not shaped like one;
//   - which program last wrote it comes off its newest `entrypoint`: the
//     Claude app, a terminal, or nobody worth naming (Lanes' own `sdk-cli`);
//   - `claude agents --json` is read row by row, a row only when its pid,
//     session and folder are all there; an answer that is not a list (an
//     older CLI answers with its help) is "could not ask", not "nothing";
//   - a thread is running elsewhere when a process in the vault's folder
//     holds it and that process is not Lanes' own for it — a second pid on a
//     session Lanes holds too is exactly the case to catch; another folder's
//     process is not the vault's; busy anywhere is busy;
//   - a thread's record says where it has been (`remote`, `via`);
//   - a copy cut from it (forkThread) is a session of its own: its
//     `bridge-session` lines are let go, so resuming the copy claims no page
//     on claude.ai, and it has exactly as many lines as it was cut with.
//
// Red before: there was no src/shared/elsewhere.ts, a record had no `remote`,
// and a copy kept the original's claude.ai session.
//
//   node --experimental-strip-types checks/elsewhere.mjs
import { build } from 'esbuild'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const E = await import(join(here, '..', 'src/shared/elsewhere.ts'))

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

/* ---------- a claude.ai session's id ---------- */

ok('cse_ is shown as session_', E.remoteId('cse_01AbCdEf2345'), 'session_01AbCdEf2345')
ok('session_ stays', E.remoteId('session_01AbCdEf2345'), 'session_01AbCdEf2345')
ok('the empty id is none', E.remoteId(''), null)
ok('nor is anything else', [E.remoteId('https://evil.example/x'), E.remoteId('cse_../../x'), E.remoteId(42)], [null, null, null])
ok('its page', E.remoteUrl('cse_01AbCdEf2345'), 'https://claude.ai/code/session_01AbCdEf2345')

const S = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const bridge = (id) => ({ type: 'bridge-session', sessionId: S, bridgeSessionId: id, lastSequenceNum: 3 })
ok('no bridge line, no page', E.remoteOf([{ type: 'user' }]), null)
ok('the last id written', E.remoteOf([bridge('cse_01First000'), { type: 'user' }, bridge('cse_01Second00')]), 'session_01Second00')
ok('kept after it let go', E.remoteOf([bridge('cse_01First000'), bridge('')]), 'session_01First000')
ok('a malformed id is passed over', E.remoteOf([bridge('cse_01First000'), bridge('not an id')]), 'session_01First000')

/* ---------- who wrote it last ---------- */

ok('the Claude app', E.viaOf([{ entrypoint: 'cli' }, { entrypoint: 'claude-desktop' }]), 'app')
ok('a terminal', E.viaOf([{ entrypoint: 'claude-desktop' }, { entrypoint: 'cli' }]), 'terminal')
ok('Lanes is nobody to name', E.viaOf([{ entrypoint: 'claude-desktop' }, { entrypoint: 'sdk-cli' }]), null)
ok('a subagent line is not the writer', E.viaOf([{ entrypoint: 'cli' }, { entrypoint: 'sdk-cli', isSidechain: true }]), 'terminal')
ok('nothing says', E.viaOf([{ type: 'user' }]), null)

/* ---------- claude agents --json ---------- */

const V = '/Users/x/Vault'
const row = (pid, sessionId, status = 'idle', cwd = V) => ({ pid, cwd, kind: 'interactive', startedAt: 1, sessionId, name: 'n', status })
const T2 = '11111111-2222-4333-8444-555555555555'
const T3 = '99999999-2222-4333-8444-555555555555'
ok('an older CLI answers with help: could not ask', E.liveRows('Usage: claude [options]'), null)
ok('nor is an object a list', E.liveRows('{"pid":1}'), null)
ok('nothing running', E.liveRows('[]'), [])
ok(
  'rows that can be told apart, and only those',
  E.liveRows(JSON.stringify([row(10, S), { pid: 'x', sessionId: S, cwd: V }, { pid: 11, sessionId: 'nope', cwd: V }, { pid: 12, sessionId: T2 }, row(13, T2, 'busy')])),
  [
    { pid: 10, sessionId: S, cwd: V, status: 'idle' },
    { pid: 13, sessionId: T2, cwd: V, status: 'busy' }
  ]
)

const same = (cwd) => cwd === V
const mine = new Map([[S, 500]])
const ours = (id) => mine.get(id)
ok(
  "Lanes' own process is not elsewhere",
  E.elsewhereOf([row(500, S)], same, ours),
  []
)
ok(
  'a second process on a session Lanes holds is',
  E.elsewhereOf([row(500, S), row(777, S, 'busy')], same, ours),
  [{ id: S, busy: true }]
)
ok(
  "another folder's process is not the vault's",
  E.elsewhereOf([row(30, T2, 'busy', '/Users/x/Other')], same, ours),
  []
)
ok(
  'two holders, busy if either is; sorted',
  E.elsewhereOf([row(41, T3), row(40, T2), row(42, T3, 'busy')], same, ours),
  [
    { id: T2, busy: false },
    { id: T3, busy: true }
  ]
)
ok('the same answer is no change', E.sameElsewhere([{ id: S, busy: false }], [{ id: S, busy: false }]), true)
ok('busy is a change', E.sameElsewhere([{ id: S, busy: false }], [{ id: S, busy: true }]), false)

/* ---------- continue on phone: the CLI's answer to the switch ---------- */

ok('its session_url, when it is a page on claude.ai', E.phoneUrlOf({ session_url: 'https://claude.ai/code/session_01AbCdEf2345', bridge_session_id: 'cse_01Other0000' }), 'https://claude.ai/code/session_01AbCdEf2345')
ok('else the page its bridge session names', E.phoneUrlOf({ bridge_session_id: 'cse_01AbCdEf2345' }), 'https://claude.ai/code/session_01AbCdEf2345')
ok(
  'a link anywhere else is not followed',
  [
    E.phoneUrlOf({ session_url: 'https://evil.example/code/session_01AbCdEf2345' }),
    E.phoneUrlOf({ session_url: 'http://claude.ai/code/session_01AbCdEf2345' }),
    E.phoneUrlOf({ session_url: 'https://claude.ai.evil.example/x' }),
    E.phoneUrlOf({ session_url: 'https://user@claude.ai/x' }),
    E.phoneUrlOf({ session_url: 'javascript:alert(1)' })
  ],
  [null, null, null, null, null]
)
ok('nor is no answer a page', [E.phoneUrlOf(null), E.phoneUrlOf({}), E.phoneUrlOf('https://claude.ai/code/x')], [null, null, null])
ok('a refusal in its own words', E.phoneRefusal('Remote Control is not available inside a cloud session.', 'x'), 'Remote Control is not available inside a cloud session.')
ok('none said: the fallback', [E.phoneRefusal('', 'fallback'), E.phoneRefusal(undefined, 'fallback'), E.phoneRefusal('   ', 'fallback')], ['fallback', 'fallback', 'fallback'])
ok('a long one is cut to a card', E.phoneRefusal('a'.repeat(400), 'x').length, 300)

/* ---------- a thread's record, and a copy cut from it ---------- */

const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-elsewhere-')))
const vault = join(work, 'vault')
await mkdir(vault)
const sessions = join(homedir(), '.claude', 'projects', vault.replace(/[^a-zA-Z0-9]/g, '-'))
await mkdir(sessions, { recursive: true })
try {
  await build({
    stdin: {
      contents:
        "export { setVault } from './src/main/config.ts'\n" +
        "export { distill, forkThread } from './src/main/sessions.ts'\n",
      resolveDir: join(here, '..'),
      loader: 'ts'
    },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: join(work, 'reader.mjs'),
    logLevel: 'error'
  })
  const { setVault, distill, forkThread } = await import(pathToFileURL(join(work, 'reader.mjs')).href)
  setVault(vault)

  const line = (o) => JSON.stringify({ sessionId: S, cwd: vault, userType: 'external', isSidechain: false, ...o })
  const lines = [
    line({ type: 'user', uuid: 'u1', parentUuid: null, timestamp: '2026-11-28T10:00:00Z', entrypoint: 'claude-desktop', message: { role: 'user', content: 'Started on the phone.' } }),
    JSON.stringify(bridge('cse_01PhoneSession0')),
    line({ type: 'assistant', uuid: 'a1', parentUuid: 'u1', timestamp: '2026-11-28T10:00:05Z', entrypoint: 'claude-desktop', message: { role: 'assistant', model: 'claude-sonnet-5', content: [{ type: 'text', text: 'Answered there.' }] } }),
    line({ type: 'user', uuid: 'u2', parentUuid: 'a1', timestamp: '2026-11-28T10:01:00Z', entrypoint: 'claude-desktop', message: { role: 'user', content: 'And again.' } }),
    line({ type: 'assistant', uuid: 'a2', parentUuid: 'u2', timestamp: '2026-11-28T10:01:05Z', entrypoint: 'claude-desktop', message: { role: 'assistant', model: 'claude-sonnet-5', content: [{ type: 'text', text: 'Again answered.' }] } })
  ]
  const file = join(sessions, `${S}.jsonl`)
  await writeFile(file, lines.join('\n') + '\n')

  const rec = await distill(S, file, 0, 0)
  ok('the record knows its page', rec.remote, 'session_01PhoneSession0')
  ok('and who wrote it last', rec.via, 'app')

  const plain = 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeeee'
  await writeFile(join(sessions, `${plain}.jsonl`), [lines[0], lines[2]].map((l) => l.replaceAll(S, plain).replaceAll('claude-desktop', 'sdk-cli')).join('\n') + '\n')
  const rec2 = await distill(plain, join(sessions, `${plain}.jsonl`), 0, 0)
  ok('a thread Lanes ran has neither', [rec2.remote, rec2.via], [null, null])

  const cut = await forkThread(S, 3, true)
  ok('the copy is made', cut.ok, true)
  if (cut.ok) {
    const copy = (await readFile(join(sessions, `${cut.at.id}.jsonl`), 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l))
    ok('as many lines as it was cut with', copy.length, cut.at.sharedLines)
    ok('every line is the copy\'s', copy.every((o) => o.sessionId === cut.at.id), true)
    const b = copy.find((o) => o.type === 'bridge-session')
    ok('its claude.ai session let go', b && { id: b.bridgeSessionId, seq: b.lastSequenceNum }, { id: '', seq: 0 })
    const rec3 = await distill(cut.at.id, join(sessions, `${cut.at.id}.jsonl`), 0, 0)
    ok('so the copy has no page of its own', rec3.remote, null)
    const original = (await readFile(file, 'utf8')).split('\n').filter(Boolean)
    ok('and the original is untouched', original, lines)
  }
} finally {
  await rm(work, { recursive: true, force: true })
  await rm(sessions, { recursive: true, force: true })
}

console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
