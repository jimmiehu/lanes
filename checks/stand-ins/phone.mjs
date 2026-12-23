#!/usr/bin/env node
// A STAND-IN PHONE SESSION, so a check can watch Lanes meet one.
//
// A session started on the phone into a folder on this Mac is run by the
// Claude app, which keeps a Claude Code process up for it between turns and
// writes the transcript where Lanes reads the vault's threads. This plays that
// part for a throwaway vault and its fixture thread, and nothing else:
//
//   node phone.mjs --prepare <vault> <session>
//       Before the app starts. Marks the fixture thread as one that has been
//       on the phone: a `bridge-session` line naming a claude.ai session, as
//       the CLI writes when Remote Control attaches, and the Claude app's
//       `entrypoint` on a line of its own.
//
//   node phone.mjs <vault> <session> <agents.json> [turnAtMs] [endAtMs]
//       While the app runs. Lists itself in <agents.json> as the process
//       holding <session> (the file the stand-in CLI answers `claude agents
//       --json` from), idle. At turnAtMs (25,000) it is busy, writes a turn
//       taken on the phone — a question and its answer, a second apart — and
//       is idle again. At endAtMs (45,000) it lets go: it takes itself out of
//       the list and leaves. It also leaves on SIGTERM, and after two minutes
//       whatever happens, so a check that died cannot leave it holding on.
//
// It writes only inside /private/tmp (or the system's temp folder): the
// vault's transcript in ~/.claude/projects — the check's own throwaway one —
// and the agents file in the check's world.
import { appendFileSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const prepare = args[0] === '--prepare'
const [vault, session, agents, turnRaw, endRaw] = prepare ? args.slice(1) : args

// Both by name and as it really is: macOS's own is under /var, a link to /private/var.
const TMP = [tmpdir(), realpathSync(tmpdir()), '/private/tmp', '/tmp']
if (!vault || !TMP.some((t) => vault.startsWith(t + '/'))) {
  console.error('phone.mjs: the vault must be a throwaway one under the temp folder')
  process.exit(2)
}
const sessions = join(homedir(), '.claude', 'projects', vault.replace(/[^a-zA-Z0-9]/g, '-'))
const file = join(sessions, `${session}.jsonl`)

/** The claude.ai session this one is attached to. Made up, and shaped like one. */
const REMOTE = 'cse_01PhoneStandInSession0001'

const lastUuid = () => {
  const lines = readFileSync(file, 'utf8').split('\n').filter((l) => l.trim())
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

const append = (o) => appendFileSync(file, JSON.stringify(o) + '\n')

if (prepare) {
  append({ type: 'bridge-session', sessionId: session, bridgeSessionId: REMOTE, lastSequenceNum: 4 })
  // The Claude app's mark, on a line the thread draws nothing for.
  append({ type: 'last-prompt', lastPrompt: 'And the rest of it?', sessionId: session, entrypoint: 'claude-desktop' })
  process.exit(0)
}

const TURN_AT = Number(turnRaw) || 25_000
const END_AT = Number(endRaw) || 45_000

const list = (status) =>
  writeFileSync(
    agents,
    JSON.stringify([{ pid: process.pid, cwd: vault, kind: 'interactive', startedAt: Date.now(), sessionId: session, name: 'phone', status }])
  )

const leave = () => {
  rmSync(agents, { force: true })
  process.exit(0)
}
process.on('SIGTERM', leave)
process.on('SIGINT', leave)

list('idle')

setTimeout(() => {
  list('busy')
  const asked = lastUuid()
  const q = '00000000-0000-4000-8000-00000000a001'
  const a = '00000000-0000-4000-8000-00000000a002'
  const at = Date.now()
  append({
    parentUuid: asked,
    isSidechain: false,
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text: 'Asked from the phone: is the alpha note still current?' }] },
    uuid: q,
    timestamp: new Date(at).toISOString(),
    cwd: vault,
    sessionId: session,
    userType: 'external',
    entrypoint: 'claude-desktop'
  })
  setTimeout(() => {
    append({
      parentUuid: q,
      isSidechain: false,
      type: 'assistant',
      message: { role: 'assistant', model: 'claude-sonnet-5', content: [{ type: 'text', text: 'Answered on the phone: yes, the alpha note is current.' }] },
      uuid: a,
      timestamp: new Date(at + 1000).toISOString(),
      cwd: vault,
      sessionId: session,
      userType: 'external',
      entrypoint: 'claude-desktop'
    })
    list('idle')
  }, 1000)
}, TURN_AT)

setTimeout(leave, END_AT)
setTimeout(leave, 120_000)
