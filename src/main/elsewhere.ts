import { spawn } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  elsewhereOf,
  liveRow,
  liveRows,
  sameElsewhere,
  type Elsewhere,
  type LiveRow
} from '../shared/elsewhere'
import { projectDirFor, sessionsDir, VAULT } from './config'
import { claudeMissing, resolveClaude } from './which'

/**
 * WHICH OF THE VAULT'S THREADS ARE RUNNING SOMEWHERE ELSE RIGHT NOW.
 *
 * A session started from the phone into the vault is run by the Claude app on
 * this Mac, and it stays up between turns, waiting for the next one. While it
 * does, Lanes must not run a second process on the same transcript: each would
 * carry on from its own copy of the conversation, and the thread would part
 * in two. So before Lanes starts a process for a thread it asks, and the rail
 * and the pane say what it found. The rules for reading the answer are in
 * shared/elsewhere.ts; this is the asking.
 *
 * Asked of `claude agents --json`, which lists every live Claude Code process
 * on this Mac and the session it holds. That is the CLI's own answer for
 * scripts, and costs a fifth of a second. A CLI too old to have it answers
 * with its help instead, and then the session files it reads are read
 * directly — `~/.claude/sessions/<pid>.json`, one per running process — each
 * taken only while its pid is still alive.
 */

/** How old an answer may be before it is asked again, at the most. */
const FRESH_MS = 1500
const ASK_TIMEOUT_MS = 5000

let last: Elsewhere[] = []
let lastAt = 0
let asking: Promise<Elsewhere[]> | null = null
/** False once the command has been seen not to answer, so the files are read from then on. */
let commandAnswers = true

function run(bin: string, args: string[], path: string): Promise<string | null> {
  return new Promise((done) => {
    let out = ''
    let settled = false
    const finish = (v: string | null): void => {
      if (settled) return
      settled = true
      done(v)
    }
    try {
      const child = spawn(bin, args, {
        cwd: VAULT || undefined,
        env: { ...process.env, PATH: path },
        stdio: ['ignore', 'pipe', 'ignore']
      })
      const timer = setTimeout(() => {
        child.kill()
        finish(null)
      }, ASK_TIMEOUT_MS)
      child.stdout.setEncoding('utf8')
      child.stdout.on('data', (c: string) => {
        out += c
      })
      child.on('error', () => {
        clearTimeout(timer)
        finish(null)
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        finish(code === 0 ? out : null)
      })
    } catch {
      finish(null)
    }
  })
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    // Somebody else's process, still there: alive, and not ours to signal.
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** The CLI's own session files, for a CLI that has no `agents --json`. */
async function fromFiles(): Promise<LiveRow[]> {
  const dir = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'sessions')
  let names: string[]
  try {
    names = await readdir(dir)
  } catch {
    return []
  }
  const out: LiveRow[] = []
  for (const name of names) {
    if (!/^\d+\.json$/.test(name)) continue
    try {
      const rows = liveRow(JSON.parse(await readFile(join(dir, name), 'utf8')))
      for (const r of rows) if (alive(r.pid)) out.push(r)
    } catch {
      // Half-written, or gone between the listing and the read.
    }
  }
  return out
}

async function liveNow(): Promise<LiveRow[]> {
  if (claudeMissing()) return []
  if (commandAnswers) {
    const c = resolveClaude()
    const text = await run(c.bin, ['agents', '--json'], c.path)
    const rows = text === null ? null : liveRows(text)
    if (rows) return rows
    commandAnswers = false
  }
  return fromFiles()
}

/**
 * The vault's threads that another process holds, asked afresh unless the
 * last answer is younger than `maxAge`. `ours` is the pid of Lanes' own
 * process for a session, if it has one. Concurrent askers share one ask.
 */
export async function checkElsewhere(
  ours: (id: string) => number | undefined,
  maxAge = FRESH_MS
): Promise<{ list: Elsewhere[]; changed: boolean }> {
  if (Date.now() - lastAt < maxAge) return { list: last, changed: false }
  if (!asking) {
    asking = (async () => {
      const dir = sessionsDir()
      const rows = await liveNow()
      return elsewhereOf(rows, (cwd) => projectDirFor(cwd) === dir, ours)
    })().finally(() => {
      asking = null
    })
  }
  const was = last
  const list = await asking
  last = list
  lastAt = Date.now()
  return { list, changed: !sameElsewhere(was, list) }
}

/** The last answer, without asking. */
export function elsewhereCached(): Elsewhere[] {
  return last
}

/**
 * How far a thread's transcript has got, for a window following one that is
 * written somewhere else: it re-reads the thread when this moves.
 */
export async function transcriptStamp(id: string): Promise<string | null> {
  try {
    const s = await stat(join(sessionsDir(), `${id}.jsonl`))
    return `${s.mtimeMs}:${s.size}`
  } catch {
    return null
  }
}
