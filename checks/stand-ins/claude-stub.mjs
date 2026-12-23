#!/usr/bin/env node
// A STAND-IN `claude`, so that no driven check ever spends a real turn.
//
// One script where the README used to have six shell stubs under /tmp/stub/.
// The runner hands it to the app as LANES_CLAUDE, through a two-line sh
// wrapper that sets STUB_MODE and execs `node checks/stand-ins/claude-stub.mjs
// "$@"`. Plain Node, no dependencies. It writes two things, ever: `review`'s
// edit, to a note inside the vault it was started in, and `artifact`'s files,
// inside that vault — and only when that vault is a throwaway one under the
// temp directory. The real vault is never a test subject, not even by a
// stand-in pointed at it by mistake.
//
// What the app asks of a `claude`, and what this answers:
//
//   claude auth status           {"loggedIn":true,"authMethod":"stand-in"},
//                                in every mode but `signedout`
//   claude --version             a version line
//   claude agents --json         the live Claude Code processes: the list in
//                                the file STUB_AGENTS names, as it is when
//                                asked (checks/stand-ins/phone.mjs keeps one),
//                                or `[]` when there is none
//   claude -p <prompt> --model…  a one-shot: the namer (title.ts) or the model
//                                probe (models.ts). Answered at once
//   claude -p --input-format     a turn (cli.ts): stream-json in, stream-json
//          stream-json …         out, and what comes out is the MODE's
//
// STUB_MODE, for a turn — the six modes keep the README stubs' bytes, timings
// and exit codes exactly:
//
//   ok        (default) every user line on stdin answered "ok" and a `result`,
//             STUB_DELAY ms after it arrives (300). Stays up for the next line,
//             as the real CLI does, and goes when stdin closes
//   slow      says nothing, exits 0 after 4 s — long enough to be elsewhere
//   limit     the headless usage-limit line on stderr, reset 8,100 s out; exit 1
//   fault     mentions a limit and a reset, and is NOT one; exit 1
//   usage     answers, then a `rate_limit_event`: session 8,100 s out at
//             STUB_USED (0.17), week six days out at 2%
//   review    reads the prompt, takes the first anchored CriticMarkup comment
//             out of the note it names in backticks — anchor unwrapped, words
//             left, rewritten the way `perl -0pi` does — and answers
//   window    a turn on claude-opus-5-5 that sent 828,186 tokens, and a
//             `result` saying each model's window
//   signedout `auth status` says loggedIn false (for signed-out.js), and a
//             turn fails the way a lapsed login does
//   artifact  writes the files a message asks for, the way Claude's Write
//             tool does, and answers with the rest of the message. In a
//             message, `<<write path` … `>>` (each on its own line) is written
//             at once, behind a Write tool row naming the path; `<<edit
//             path` … `>>` the same, behind an Edit row; `<<later ms
//             path` … `>>` is written `ms` after the turn, with no row and no
//             turn around it — a change from outside; `<<remove path>>`, on a
//             line of its own, takes a file away at once, with no row, as
//             something outside would. Paths are the vault's.
//             What is left of the message, trimmed, is the reply ("ok" if
//             nothing is). Stays up for the next line, as `ok` does
//   ask       Guarded, as the CLI does it headless: a typed message is a
//             command Claude wants to run — `wc -w chapters/*.md` ("Count the
//             words in each chapter"), or `rm -r drafts/old` for a message
//             that says tidy — refused with a `permission_denied` under
//             `--permission-mode manual` unless the vault's
//             `.claude/settings.json` allows it (`Bash(wc *)`-style rules),
//             and run under any other mode. An answer's continuation
//             ("Approved…") runs it; a no ("No — do not…") is taken. Stays up
//             for the next line, as `ok` does
//
// BACKGROUND WORK, in `ok`: a message with `[background 1500 4000]` in it has
// an agent sent off in the background for each number (an Agent row, launched),
// the answer given without them, and each agent coming back that many ms after
// the turn ends — as the CLI does it, with a turn on the notification that
// nobody typed: Claude's words (STUB_FOLLOWUP, `{n}` the agent's number) and a
// `result`. With STUB_TRANSCRIPT=1 the notification goes in the transcript as
// the CLI writes it, a user line starting `<task-notification>`.
//
// STUB_DELAY (ms) replaces slow's 4,000, and is a wait before the answer in
// every other turn mode (0 in the README modes, 300 in `ok`). STUB_REPLY is
// what `ok` says. STUB_TITLE is what the namer gets: "Stand-in thread" in
// `ok`, nothing in the README modes — under the shell stubs no thread was ever
// named, and a check written against them must not meet a name it never saw.
// STUB_IDLE (ms, 120,000) is how long it waits on a silent stdin before going:
// a stand-in nobody is talking to must not outlive the check that started it.
//
// CONTINUE ON PHONE, in `ok` mode — what a thread opened to the phone needs of
// its process (cli.ts phoneOn):
//
//   STUB_TRANSCRIPT=1  each turn is written to the session's transcript, the
//                      question when it arrives and the answer before its
//                      `result`, as the real CLI writes them — a thread on
//                      the phone is read back from there. Only for a vault
//                      under the temp folder (LANES_VAULT, else the cwd)
//   control_request    `remote_control` is answered as the CLI answers it:
//                      enabled, after STUB_RC_DELAY ms (600), with a made-up
//                      claude.ai session (session_url, bridge_session_id…),
//                      and a `bridge-session` line naming it in the
//                      transcript; disabled, with an empty one. STUB_RC=refuse
//                      says no, in the words the CLI uses in a cloud session.
//                      Any other subtype is unsupported, as an older CLI says
//   STUB_RC_TURN_MS    a turn from the phone, this long after Remote Control
//                      came on: the question in the transcript, then the
//                      answer on stdout STUB_RC_ANSWER_MS (400) later — the
//                      way the CLI runs a message that came over the bridge,
//                      whose question stdout never carries
//
// The model probe refuses an id with whitespace in it, in the CLI's own words,
// and takes anything else — enough for models.js, which sends `opus 4.` and
// `claude-opus-4-5`.
//
// It writes no transcript. The shell stubs did not either, and none of the
// checks that use them reads one back. The app lists threads from
// ~/.claude/projects/<vault>/*.jsonl, so a thread only a stand-in answered is
// not there after a relaunch; a check that needs one on disk takes the
// `thread` fixture (checks/thread-fixture.mjs).
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'

const argv = process.argv.slice(2)
const env = process.env
const MODE = (env.STUB_MODE || 'ok').trim()
const MODES = ['ok', 'slow', 'limit', 'fault', 'usage', 'review', 'window', 'signedout', 'artifact', 'ask']

const ms = (raw, fallback) => {
  const n = Number(raw)
  return raw !== undefined && raw !== '' && Number.isFinite(n) && n >= 0 ? n : fallback
}
const DELAY = (fallback) => ms(env.STUB_DELAY, fallback)
const IDLE = ms(env.STUB_IDLE, 120_000)
const sleep = (t) => new Promise((r) => setTimeout(r, t))
const now = () => Math.floor(Date.now() / 1000)
const real = (p) => {
  try {
    return realpathSync(p)
  } catch {
    return null
  }
}
const within = (child, parent) => {
  const r = relative(parent, child)
  return r !== '' && !r.startsWith('..') && !isAbsolute(r)
}

// A reader that has gone away — the namer kills its child once it has a title
// — is not an error worth a stack trace on somebody's console.
for (const s of [process.stdout, process.stderr]) {
  s.on('error', (e) => process.exit(e?.code === 'EPIPE' ? (process.exitCode ?? 0) : 1))
}

const write = (stream, text) => new Promise((done) => stream.write(text, () => done()))
const out = (line) => write(process.stdout, line + '\n')
const err = (line) => write(process.stderr, line + '\n')

/**
 * Every line is awaited onto the pipe as it is written, so by the time this
 * runs everything said has left the process — on macOS a pipe write is
 * asynchronous, and a bare process.exit() after it can drop the tail.
 */
async function exit(code, after = 0) {
  if (after) await sleep(after)
  process.exit(code)
}

/**
 * Lines off stdin, one at a time, until it closes or goes quiet for STUB_IDLE.
 * `onLine` may be async; lines are handled in the order they came.
 */
function readLines(onLine, onEnd) {
  let buf = ''
  let chain = Promise.resolve()
  let ended = false
  let idle
  const end = () => {
    if (ended) return
    ended = true
    clearTimeout(idle)
    process.stdin.pause()
    if (buf) {
      const last = buf
      buf = ''
      chain = chain.then(() => onLine(last))
    }
    void chain.then(onEnd)
  }
  const arm = () => {
    clearTimeout(idle)
    idle = setTimeout(end, IDLE)
  }
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk) => {
    if (ended) return
    arm()
    buf += chunk
    let nl
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      chain = chain.then(() => onLine(line))
    }
  })
  process.stdin.on('end', end)
  process.stdin.on('error', end)
  arm()
  return { stop: end }
}

/** The text a stream-json user line carries, or the raw line if it is not one. */
function textOf(line) {
  try {
    const m = JSON.parse(line)
    const c = m?.message?.content
    if (typeof c === 'string') return c
    if (Array.isArray(c)) return c.filter((b) => b?.type === 'text').map((b) => String(b.text ?? '')).join('\n')
  } catch {
    // Not JSON: the shell stub grepped the raw line, so this does too.
  }
  return line
}

/* ---------- not a turn ---------- */

if (argv[0] === 'auth' && argv[1] === 'status') {
  await out(
    MODE === 'signedout'
      ? '{"loggedIn":false,"authMethod":"none"}'
      : '{"loggedIn":true,"authMethod":"stand-in"}'
  )
  await exit(0)
}

if (argv[0] === 'agents' && argv.includes('--json')) {
  let text = '[]'
  try {
    if (env.STUB_AGENTS) text = readFileSync(env.STUB_AGENTS, 'utf8').trim() || '[]'
  } catch {
    // No file yet, or none any more: nothing is running.
  }
  await out(text)
  await exit(0)
}

if (argv[0] === '--version' || argv[0] === '-v') {
  await out('2.1.285 (Claude Code)')
  await exit(0)
}

if (!MODES.includes(MODE)) {
  await err(`claude-stub: no such STUB_MODE "${MODE}" (one of ${MODES.join(', ')})`)
  await exit(2)
}

const flag = (name) => {
  const i = argv.indexOf(name)
  return i === -1 ? undefined : argv[i + 1]
}
const isTurn = flag('--input-format') === 'stream-json'
const print = argv.includes('-p') || argv.includes('--print')

if (print && !isTurn) {
  const prompt = flag('-p') ?? flag('--print') ?? ''
  const model = flag('--model')
  if (model !== undefined && (!model.trim() || /\s/.test(model))) {
    await err(
      `There's an issue with the selected model (${model}). It may not exist or you may not have access to it.`
    )
    await exit(1)
  }
  if (prompt.includes('<transcript>')) {
    const title = env.STUB_TITLE ?? (MODE === 'ok' ? 'Stand-in thread' : '')
    if (title) await out(title)
  } else {
    await out(env.STUB_REPLY || 'ok')
  }
  await exit(0)
}

if (!isTurn) {
  await err(`claude-stub: nothing to stand in for: claude ${argv.join(' ')}`)
  await exit(2)
}

/* ---------- a turn, by mode ---------- */

switch (MODE) {
  case 'slow':
    // printf '#!/bin/sh\nsleep 4\nexit 0\n'
    await exit(0, DELAY(4000))
    break

  case 'limit':
    await sleep(DELAY(0))
    await err(`Claude AI usage limit reached|${now() + 8100}`)
    await exit(1)
    break

  case 'fault':
    await sleep(DELAY(0))
    await err('Subagent nesting limit reached (depth 3 of 3). Reset and try again.')
    await exit(1)
    break

  case 'signedout':
    await sleep(DELAY(0))
    await err('Failed to authenticate: OAuth session expired and could not be refreshed')
    await exit(1)
    break

  case 'usage': {
    await sleep(DELAY(0))
    const n = now()
    const s = n + 8100
    const w = n + 518400
    // ${STUB_USED:-0.17}: printed as given, unset or empty both meaning 0.17.
    const u = env.STUB_USED || '0.17'
    await out('{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"ok"}]}}')
    await out(
      `{"type":"rate_limit_event","rate_limit_info":{"status":"allowed","resetsAt":${s},"rateLimitType":"five_hour","overageStatus":"rejected","isUsingOverage":false,"unifiedWindows":{"five_hour":{"utilization":${u},"resetsAt":${s}},"seven_day":{"utilization":0.02,"resetsAt":${w}}}},"uuid":"u","session_id":"s"}`
    )
    await out('{"type":"result","subtype":"success","duration_ms":800}')
    await exit(0, 1000)
    break
  }

  case 'window':
    await sleep(DELAY(0))
    await out(
      '{"type":"assistant","message":{"role":"assistant","model":"claude-opus-5-5","content":[{"type":"text","text":"ok"}],"usage":{"input_tokens":6,"cache_creation_input_tokens":2180,"cache_read_input_tokens":826000,"output_tokens":40}}}'
    )
    await out(
      '{"type":"result","subtype":"success","duration_ms":700,"modelUsage":{"claude-opus-5-5":{"inputTokens":6,"cacheReadInputTokens":826000,"cacheCreationInputTokens":2180,"contextWindow":1000000},"claude-haiku-4-5-20251001":{"inputTokens":900,"cacheReadInputTokens":0,"cacheCreationInputTokens":0,"contextWindow":200000}}}'
    )
    await exit(0, 1000)
    break

  case 'review': {
    // `read -r line`: the first line, or whatever there was when stdin closed.
    let first = null
    await new Promise((done) => {
      const r = readLines(
        (line) => {
          if (first === null) {
            first = line
            r.stop()
          }
        },
        done
      )
    })
    await sleep(DELAY(0))
    const path = /`[^`]*\.md`/.exec(textOf(first ?? ''))?.[0].replace(/`/g, '')
    const refused = path ? unwrapFirstComment(path) : null
    if (refused) await err(refused)
    await out(
      '{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"1. Answered here, and cleared from the note.\\n2. Left in place: I cannot tell which one is meant."}]}}'
    )
    await out('{"type":"result","subtype":"success","duration_ms":900}')
    await exit(0, 1000)
    break
  }

  case 'artifact': {
    let seq = 0
    const later = []
    readLines(
      async (line) => {
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }
        if (msg?.type !== 'user') return
        const t0 = Date.now()
        await sleep(DELAY(300))
        const asked = []
        const removed = []
        const reply =
          textOf(line)
            .replace(/<<remove ([^\n>]+)>>/g, (_all, path) => {
              removed.push(path.trim())
              return ''
            })
            .replace(/<<(write|edit|later)(?: (\d+))? ([^\n]+)\n([\s\S]*?)\n>>/g, (_all, how, ms, path, content) => {
              asked.push({ how, ms: Number(ms ?? 0), path: path.trim(), content })
              return ''
            })
            .trim() || 'ok'
        for (const path of removed) {
          const refused = removeInVault(path)
          if (refused) await err(refused)
        }
        for (const w of asked.filter((a) => a.how !== 'later')) {
          seq += 1
          const id = `toolu_stub_${process.pid}_${seq}`
          const full = resolve(process.cwd(), w.path)
          await out(
            JSON.stringify({
              type: 'assistant',
              message: {
                role: 'assistant',
                content: [
                  w.how === 'edit'
                    ? { type: 'tool_use', id, name: 'Edit', input: { file_path: full, old_string: '', new_string: w.content } }
                    : { type: 'tool_use', id, name: 'Write', input: { file_path: full, content: w.content } }
                ]
              }
            })
          )
          const refused = writeInVault(w.path, w.content)
          await out(
            JSON.stringify({
              type: 'user',
              message: {
                role: 'user',
                content: [{ type: 'tool_result', tool_use_id: id, content: refused ?? `File created successfully at: ${full}`, is_error: Boolean(refused) }]
              }
            })
          )
        }
        await out(JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: reply }] } }))
        await out(`{"type":"result","subtype":"success","duration_ms":${Date.now() - t0}}`)
        for (const w of asked.filter((a) => a.how === 'later')) {
          later.push(
            sleep(w.ms).then(async () => {
              const refused = writeInVault(w.path, w.content)
              if (refused) await err(refused)
            })
          )
        }
      },
      // What is still to be written from outside is written before it goes.
      () => Promise.all(later).then(() => exit(0))
    )
    break
  }

  case 'ask': {
    const mode = flag('--permission-mode') ?? 'default'
    let seq = 0
    /** The vault's own allow rules, read afresh each turn, as the CLI does. */
    const allows = (cmd) => {
      try {
        const rules = JSON.parse(readFileSync(join(process.cwd(), '.claude', 'settings.json'), 'utf8'))?.permissions?.allow ?? []
        return rules.some((r) => {
          const m = /^Bash\((.+?)(?: \*)?\)$/.exec(String(r))
          return m && (cmd === m[1] || cmd.startsWith(m[1] + ' '))
        })
      } catch {
        return false
      }
    }
    const say = (text) => out(JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } }))
    const land = (t0) => out(`{"type":"result","subtype":"success","duration_ms":${Date.now() - t0}}`)
    let wanted = null
    readLines(
      async (line) => {
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }
        if (msg?.type !== 'user') return
        const t0 = Date.now()
        await sleep(DELAY(200))
        const text = textOf(line).trim()
        if (/^No — do not/.test(text)) {
          wanted = null
          await say('All right, I left it.')
          await land(t0)
          return
        }
        // A continuation comes to a new process (the grant is a process
        // flag), so what was asked is read back out of its words.
        const approved = /^Approved/.test(text)
        const said = approved ? (/: (.+)$/.exec(text)?.[1] ?? '') : ''
        const call = approved && wanted
          ? wanted
          : /^rm /.test(said) || (!approved && /tidy/i.test(text))
            ? { command: 'rm -r drafts/old', description: 'Delete the old drafts folder', done: 'Deleted.' }
            : { command: 'wc -w chapters/*.md', description: 'Count the words in each chapter', done: 'Counted: 1,204 words.' }
        seq += 1
        const id = `toolu_stub_${process.pid}_${seq}`
        await out(
          JSON.stringify({
            type: 'assistant',
            message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: call.command, description: call.description } }] }
          })
        )
        if (mode === 'manual' && !approved && !allows(call.command)) {
          wanted = call
          await out(
            JSON.stringify({
              type: 'system',
              subtype: 'permission_denied',
              tool_name: 'Bash',
              tool_use_id: id,
              message: "Claude requested permissions to use Bash, but you haven't granted it yet."
            })
          )
          await say('I need a yes for that.')
          await land(t0)
          return
        }
        wanted = null
        await out(
          JSON.stringify({
            type: 'user',
            message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'done', is_error: false }] }
          })
        )
        await say(call.done)
        await land(t0)
      },
      () => exit(0)
    )
    break
  }

  case 'ok':
  default: {
    const reply = env.STUB_REPLY || 'ok'
    const session = flag('--resume') ?? flag('--session-id') ?? null
    // One turn at a time, whichever side asked: the phone's waits behind ours.
    let turns = Promise.resolve()
    const serial = (fn) => (turns = turns.then(fn, fn))
    const turn = async (asked, answer, delay, from) => {
      const t0 = Date.now()
      const q = record({ type: 'user', text: asked, from })
      await sleep(delay)
      // `[background ms ms…]` in the message: an agent sent off in the background
      // for each, the answer given without them, and each one coming back `ms`
      // after the turn ends — the CLI's own follow-up turn, unasked.
      const bg = /\[background ((?:\d+\s*)+)\]/.exec(asked)
      const later = bg ? bg[1].trim().split(/\s+/).map(Number) : []
      const ids = []
      for (const [i] of later.entries()) {
        const id = `toolu_stand_in_bg_${Date.now()}_${i}`
        ids.push(id)
        const input = { description: `Background reader ${i + 1}`, prompt: 'Read the notes.', run_in_background: true }
        await out(JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Agent', input }] } }))
        await out(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Async agent launched successfully.' }] } }))
      }
      await out(JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: answer }] } }))
      record({ type: 'assistant', text: answer, parent: q, from })
      await out(`{"type":"result","subtype":"success","duration_ms":${Date.now() - t0}}`)
      for (const [i, wait] of later.entries()) {
        // The agent at work in between, said with its parent's id, as the CLI says a subagent's calls.
        const call = { type: 'tool_use', id: `${ids[i]}_read`, name: 'Read', input: { file_path: 'garden/beds.md' } }
        setTimeout(() => void out(JSON.stringify({ type: 'assistant', parent_tool_use_id: ids[i], message: { role: 'assistant', content: [call] } })), wait / 2)
        setTimeout(() => void serial(() => cameBack(i)), wait)
      }
    }
    // One agent back: the notification in the transcript (the CLI's line, starting
    // with `<`), and a turn on it nobody typed.
    const cameBack = async (i) => {
      const t0 = Date.now()
      const n = `<task-notification>\n<task-id>stand-in-${i + 1}</task-id>\n<status>completed</status>\n<summary>Agent "Background reader ${i + 1}" completed</summary>\n</task-notification>`
      const q = record({ type: 'user', text: n })
      await sleep(DELAY(300))
      const said = (env.STUB_FOLLOWUP || 'Back from the background: reader {n} found it.').replace('{n}', String(i + 1))
      await out(JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: said }] } }))
      record({ type: 'assistant', text: said, parent: q })
      // Then more of the turn, as a real one has: a while before it ends.
      await sleep(DELAY(300) * 3)
      await out(`{"type":"result","subtype":"success","duration_ms":${Date.now() - t0}}`)
    }
    let phoneTurn = null
    readLines(
      async (line) => {
        let msg
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }
        if (msg?.type === 'control_request') {
          // Let go of: a phone turn still to come does not come.
          if (msg.request?.subtype === 'remote_control' && !msg.request.enabled) {
            clearTimeout(phoneTurn)
            phoneTurn = null
          }
          await control(msg, session, () => {
            const at = ms(env.STUB_RC_TURN_MS, -1)
            if (at < 0 || phoneTurn) return
            phoneTurn = setTimeout(
              () =>
                void serial(() =>
                  turn(
                    'Asked from the phone: what does the beta note say?',
                    'Answered on the phone: the beta note is still a draft.',
                    ms(env.STUB_RC_ANSWER_MS, 400),
                    'phone'
                  )
                ),
              at
            )
          })
          return
        }
        if (msg?.type !== 'user') return
        return serial(() => turn(textOf(line), reply, DELAY(300), 'lanes'))
      },
      () => {
        clearTimeout(phoneTurn)
        void turns.then(() => exit(0))
      }
    )
    break
  }
}

/**
 * A file `artifact` was asked to write: the vault's path, inside the vault it
 * was started in, and only when that vault is a throwaway one under the temp
 * directory. Its folders are made as Claude's Write tool makes them. The reason
 * is returned when it is refused, to be said on stderr.
 */
function writeInVault(path, content) {
  const vault = real(process.cwd())
  const temp = [real('/private/tmp'), real(tmpdir())].filter(Boolean)
  const full = vault ? resolve(vault, path) : null
  if (!vault || !full || !within(full, vault) || !temp.some((t) => within(vault, t))) {
    return `claude-stub: artifact writes only inside a throwaway vault under ${temp.join(' or ')}; left ${path} alone (cwd ${process.cwd()})`
  }
  try {
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  } catch (e) {
    return `claude-stub: could not write ${path}: ${e?.message ?? e}`
  }
  return null
}

/** A file `artifact` was asked to take away: under the same rule as a write, and only a file. */
function removeInVault(path) {
  const vault = real(process.cwd())
  const temp = [real('/private/tmp'), real(tmpdir())].filter(Boolean)
  const full = vault ? resolve(vault, path) : null
  if (!vault || !full || !within(full, vault) || !temp.some((t) => within(vault, t))) {
    return `claude-stub: artifact removes only inside a throwaway vault under ${temp.join(' or ')}; left ${path} alone (cwd ${process.cwd()})`
  }
  try {
    unlinkSync(full)
  } catch (e) {
    return `claude-stub: could not remove ${path}: ${e?.message ?? e}`
  }
  return null
}

/**
 * perl -0pi -e 's/\{==((?:(?!==\}).)+)==\}\{>>.*?<<\}/$1/' "$path"
 *
 * Byte for byte: read as latin1 so every byte is one character, `.` as
 * "anything but \n" the way Perl has it without /s, the first match only, and
 * the file always rewritten — through a work file renamed over it, which is
 * what `perl -i` has done since 5.28, so a new inode either way. `[ -f ]` first.
 *
 * The one thing the shell stub did not ask: whose note this is. A note outside
 * the vault, or a vault outside the temp directory, is left alone and the
 * reason returned, to be said on stderr — where the app shows it.
 */
function unwrapFirstComment(path) {
  let st
  try {
    st = statSync(path)
  } catch {
    return null
  }
  if (!st.isFile()) return null
  const vault = real(process.cwd())
  const note = real(path)
  const temp = [real('/private/tmp'), real(tmpdir())].filter(Boolean)
  if (!vault || !note || !within(note, vault) || !temp.some((t) => within(vault, t))) {
    return `claude-stub: review edits a note only inside a throwaway vault under ${temp.join(' or ')}; left ${path} alone (cwd ${process.cwd()})`
  }
  const body = readFileSync(path, 'latin1')
  const next = body.replace(/\{==((?:(?!==\})[^\n])+)==\}\{>>[^\n]*?<<\}/, '$1')
  const work = join(dirname(path), `.${basename(path)}.stub-${process.pid}`)
  try {
    writeFileSync(work, next, 'latin1')
    chmodSync(work, st.mode & 0o7777)
    renameSync(work, path)
  } catch {
    try {
      unlinkSync(work)
    } catch {
      // nothing to tidy
    }
  }
  return null
}

/* ---------- continue on phone ---------- */

/** The made-up claude.ai session a thread opened to the phone is attached to. */
const REMOTE = 'cse_01StandInRemoteSession0001'

/** This session's transcript, when the vault is a throwaway one and STUB_TRANSCRIPT says to keep it. */
function transcript(session) {
  if (env.STUB_TRANSCRIPT !== '1' || !session || !/^[0-9a-f-]{36}$/.test(session)) return null
  const vault = env.LANES_VAULT || process.cwd()
  // Both by name and as it really is: macOS's own is under /var, a link to /private/var.
  const temp = [tmpdir(), real(tmpdir()), '/private/tmp', '/tmp'].filter(Boolean)
  if (!temp.some((t) => vault.startsWith(t + '/'))) return null
  const dir = join(homedir(), '.claude', 'projects', vault.replace(/[^a-zA-Z0-9]/g, '-'))
  mkdirSync(dir, { recursive: true })
  return { file: join(dir, `${session}.jsonl`), vault, session }
}

let recordSeq = 0
/** The newest uuid in the transcript, for the next line's parent. */
function lastUuid(file) {
  let lines = []
  try {
    lines = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim())
  } catch {
    return null
  }
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const o = JSON.parse(lines[i])
      if (typeof o.uuid === 'string') return o.uuid
    } catch {
      // not a line worth reading
    }
  }
  return null
}

/** A line of a turn, as the CLI writes it. Answers the uuid written, or null when nothing is kept. */
function record({ type, text, parent, from }) {
  const t = transcript(flag('--resume') ?? flag('--session-id'))
  if (!t) return null
  recordSeq += 1
  const uuid = `00000000-0000-4000-8000-${String(process.pid % 1e6).padStart(6, '0')}${String(recordSeq).padStart(6, '0')}`
  const line = {
    parentUuid: parent ?? lastUuid(t.file),
    isSidechain: false,
    type,
    message:
      type === 'user'
        ? { role: 'user', content: [{ type: 'text', text }] }
        : { role: 'assistant', model: 'claude-sonnet-5', content: [{ type: 'text', text }] },
    uuid,
    timestamp: new Date().toISOString(),
    cwd: t.vault,
    sessionId: t.session,
    userType: 'external',
    entrypoint: 'sdk-cli',
    ...(from === 'phone' ? { origin: { kind: 'remote-control' } } : {})
  }
  appendFileSync(t.file, JSON.stringify(line) + '\n')
  return uuid
}

/** A control request from the host, answered the way the CLI answers it. */
async function control(msg, session, attached) {
  const id = msg.request_id
  const req = msg.request ?? {}
  const answer = (response) => out(JSON.stringify({ type: 'control_response', response }))
  if (req.subtype !== 'remote_control') {
    await answer({ subtype: 'error', request_id: id, error: `Unsupported control request subtype: ${String(req.subtype)}` })
    return
  }
  await sleep(ms(env.STUB_RC_DELAY, 600))
  if (req.enabled && env.STUB_RC === 'refuse') {
    await answer({ subtype: 'error', request_id: id, error: 'Remote Control is not available inside a cloud session.' })
    return
  }
  const t = transcript(session)
  if (req.enabled) {
    if (t) appendFileSync(t.file, JSON.stringify({ type: 'bridge-session', sessionId: session, bridgeSessionId: REMOTE, lastSequenceNum: 0 }) + '\n')
    await answer({
      subtype: 'success',
      request_id: id,
      response: {
        session_url: `https://claude.ai/code/session_${REMOTE.slice(4)}`,
        connect_url: 'https://claude.ai/code?environment=env_01StandInEnvironment',
        environment_id: 'env_01StandInEnvironment',
        bridge_epoch: 1,
        bridge_session_id: REMOTE
      }
    })
    attached()
    return
  }
  if (t) appendFileSync(t.file, JSON.stringify({ type: 'bridge-session', sessionId: session, bridgeSessionId: '', lastSequenceNum: 0 }) + '\n')
  await answer({ subtype: 'success', request_id: id, response: {} })
}
