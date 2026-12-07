/**
 * THREADS THAT LIVE SOMEWHERE ELSE TOO.
 *
 * A Lanes thread is a Claude Code session, and so is a session started from
 * the phone into this folder: the Claude app on this Mac runs it, and its
 * transcript lands in the same place every thread of the vault's is read from.
 * So it is a thread here as well. Two things follow from that, and this module
 * is the pure half of both.
 *
 * **Where a thread has been.** A session that was attached to claude.ai through
 * Remote Control says so in its transcript: the CLI writes a `bridge-session`
 * line with the claude.ai session's id when it attaches, and one with an empty
 * id when it lets go. The last id written is the session's page on claude.ai,
 * and the phone app lists the same session. Which program last wrote the
 * transcript is on every line as `entrypoint`.
 *
 * **Where a thread is running now.** `claude agents --json` lists every live
 * Claude Code process on this Mac with the session it holds. One that holds a
 * session of this vault, and is not one of Lanes' own, means the thread is
 * being written somewhere else right now — and a second process writing the
 * same transcript would split it in two, each carrying on from its own copy of
 * the conversation. `liveRows` reads that list; main decides what is whose.
 *
 * Both formats are the CLI's, not ours, so everything here is read defensively:
 * a field that is missing or the wrong shape is simply not there.
 */

/** A session's page on claude.ai, by its id there. */
export const REMOTE_BASE = 'https://claude.ai/code/'

const REMOTE_ID = /^(?:session|cse)_[A-Za-z0-9_]{6,120}$/

/**
 * The id claude.ai shows for a bridge session. The CLI attaches under a
 * `cse_…` id and links to the same session as `session_…`.
 */
export function remoteId(raw: unknown): string | null {
  if (typeof raw !== 'string' || !REMOTE_ID.test(raw)) return null
  return raw.startsWith('cse_') ? `session_${raw.slice(4)}` : raw
}

export function remoteUrl(id: string): string | null {
  const ok = remoteId(id)
  return ok ? REMOTE_BASE + ok : null
}

interface LineLike {
  type?: unknown
  bridgeSessionId?: unknown
  entrypoint?: unknown
  isSidechain?: unknown
}

/**
 * The claude.ai session this transcript was last attached to, or null for a
 * thread that never was. An attachment let go since (the empty id) still
 * counts: the session's history stays on claude.ai and the phone, which is
 * the part worth knowing. Only a transcript with no id at all is null.
 */
export function remoteOf(lines: readonly LineLike[]): string | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const l = lines[i]
    if (!l || l.type !== 'bridge-session') continue
    const id = remoteId(l.bridgeSessionId)
    if (id) return id
  }
  return null
}

/** Who wrote a transcript, as far as the app needs to say it. */
export type Via = 'app' | 'terminal'

/**
 * The program that last wrote this transcript, from the `entrypoint` on its
 * newest line that has one. `claude-desktop` is the Claude app, which is also
 * what runs a session started from the phone into a folder on this Mac; `cli`
 * is Claude Code in a terminal. Anything else — `sdk-cli`, which is how Lanes
 * runs the CLI, among them — is no one worth naming.
 */
export function viaOf(lines: readonly LineLike[]): Via | null {
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const l = lines[i]
    if (!l || l.isSidechain === true || typeof l.entrypoint !== 'string') continue
    const e = l.entrypoint
    if (e === 'cli') return 'terminal'
    if (e === 'claude-desktop' || e === 'local-agent' || e.startsWith('remote_')) return 'app'
    return null
  }
  return null
}

/** One live Claude Code process, as `claude agents --json` lists it. */
export interface LiveRow {
  pid: number
  sessionId: string
  cwd: string
  /** `busy` while a turn runs, `idle` between turns; whatever the CLI says, kept as said. */
  status: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * The rows of `claude agents --json` (or of the session files it reads), the
 * ones that can be told apart: a pid, a session id shaped like one, and a
 * folder. Anything else in the output is somebody else's business. Null when
 * the text is not a list at all — an older CLI answers the command with its
 * help — so the caller can tell "nothing running" from "could not ask".
 */
export function liveRows(text: string): LiveRow[] | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!Array.isArray(raw)) return null
  const out: LiveRow[] = []
  for (const r of raw) out.push(...liveRow(r))
  return out
}

/** One row, if it is one. As a list so a caller can spread it. */
export function liveRow(r: unknown): LiveRow[] {
  if (!r || typeof r !== 'object') return []
  const o = r as Record<string, unknown>
  const pid = o.pid
  const sessionId = o.sessionId
  const cwd = o.cwd
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return []
  if (typeof sessionId !== 'string' || !UUID.test(sessionId)) return []
  if (typeof cwd !== 'string' || !cwd) return []
  return [{ pid, sessionId, cwd, status: typeof o.status === 'string' ? o.status : '' }]
}

/** What the window is told about a thread running somewhere else. */
export interface Elsewhere {
  id: string
  /** `busy` while a turn is running there. */
  busy: boolean
}

/**
 * The vault's threads that a process other than Lanes' own holds right now.
 *
 * `sameFolder` says whether a process's folder keeps its transcripts where the
 * vault's are — the CLI files a session under its working folder, so that is
 * what makes it a thread of this vault. `ours` gives the pid Lanes' own
 * process for a session has, if it has one: a row with that pid is Lanes
 * itself, and any other pid on the same session is a second writer, which is
 * exactly the case worth knowing about even when Lanes holds one too.
 */
export function elsewhereOf(
  rows: readonly LiveRow[],
  sameFolder: (cwd: string) => boolean,
  ours: (id: string) => number | undefined
): Elsewhere[] {
  const seen = new Map<string, Elsewhere>()
  for (const r of rows) {
    if (!sameFolder(r.cwd)) continue
    if (ours(r.sessionId) === r.pid) continue
    const had = seen.get(r.sessionId)
    seen.set(r.sessionId, { id: r.sessionId, busy: (had?.busy ?? false) || r.status === 'busy' })
  }
  return [...seen.values()].sort((a, b) => a.id.localeCompare(b.id))
}

/** Whether two answers say the same thing, so the window is told only of a change. */
export function sameElsewhere(a: readonly Elsewhere[], b: readonly Elsewhere[]): boolean {
  return a.length === b.length && a.every((x, i) => x.id === b[i].id && x.busy === b[i].busy)
}

/* ---------- a thread of Lanes' own, open to the phone ---------- */

/**
 * CONTINUE ON PHONE. The other way round from the rest of this module: not a
 * session the Claude app runs that Lanes follows, but one of Lanes' own that
 * it opens to the phone. The thread's process is asked to turn Remote Control
 * on (the CLI's `remote_control` control request, which IDE hosts use too);
 * it attaches the session to claude.ai, and the Claude app on the phone lists
 * it. Turns typed there and turns typed in Lanes go into the one process, one
 * after the other, so nothing is split — which is why Lanes can go on writing
 * in a thread that is on the phone this way, and not in one the Claude app runs.
 *
 * `starting` while the CLI is asked, `on` once it has said where the session
 * is, `failed` with its own words when it said no. Off is no record at all.
 */
export interface Phone {
  id: string
  state: 'starting' | 'on' | 'failed'
  /** The session's page on claude.ai, once the CLI has said. */
  url: string | null
  /** What the CLI said when it would not, in its words. */
  error: string | null
  /** A turn is running in the thread's process, from either side. */
  busy: boolean
}

/**
 * Where the CLI's answer to `remote_control {enabled: true}` says the session
 * is. Its `session_url` when that is a page on claude.ai, else the page its
 * `bridge_session_id` names; anything else is no page. An answer is the CLI's,
 * not ours, and a link from it is opened in the browser, so it is held to
 * the one place it should point.
 */
export function phoneUrlOf(response: unknown): string | null {
  if (!response || typeof response !== 'object') return null
  const r = response as { session_url?: unknown; bridge_session_id?: unknown }
  if (typeof r.session_url === 'string') {
    try {
      const u = new URL(r.session_url)
      if (u.protocol === 'https:' && u.hostname === 'claude.ai' && !u.username && !u.password && !u.port) {
        return u.href
      }
    } catch {
      // not a URL; the id may still say
    }
  }
  return typeof r.bridge_session_id === 'string' ? remoteUrl(r.bridge_session_id) : null
}

/**
 * The CLI's words for a refusal, cut to what a card can hold. A control
 * response's `error` is a sentence ("Remote Control is not available inside a
 * cloud session."); anything else is said plainly as no answer.
 */
export function phoneRefusal(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  if (!s) return fallback
  return s.length > 300 ? `${s.slice(0, 299).trimEnd()}…` : s
}
