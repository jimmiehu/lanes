import { protocol } from 'electron'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { mkdir, open, readdir, readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { VAULT } from './config'
import { artifactPath, assetPath, vaultPath, walked } from './notes'
import { fold, parseQuery, rank } from '../shared/find'
import { MEDIA_SCHEME } from '../shared/media.ts'
import { PLUGIN_SCHEME } from '../shared/plugins'
import {
  ACTIONS_LOG_MAX,
  ACTS_PER_MINUTE,
  INTENT_MAX,
  STATUS_MAX,
  actLine,
  actionsPathOf,
  applyCommentOp,
  artifactHeaders,
  frameServes,
  readIntent,
  readStatus,
  shortenLog,
  statusPathOf,
  STATE_GAP_MS,
  STATE_MAX,
  readPageState,
  readStateFile,
  stateFile,
  statePathOf,
  type StateGot,
  type StateSet,
  type Acted,
  type ActsAnswer,
  actsWithStatus,
  readLog,
  isArtifactPath,
  readCommentOp,
  quoteLine,
  readSidecar,
  sidecarPathOf,
  type Sidecar,
  type ArtifactComments,
  SCHEME,
  titleOfHtml,
  typeOf,
  vaultPathOfUrl,
  withAgent
} from '../shared/artifacts'
import type { ArtifactInfo, CommentHit } from '../shared/types'

/**
 * ARTIFACTS, SERVED. An artifact is an `.html` file in the vault, drawn on the
 * right in a frame the window sandboxes (`ArtifactPaneBody`). Its page and
 * every file it loads come from here, under a scheme of the app's own, and
 * nowhere else: `lanes-artifact://vault/<path>` for the vault, through main's
 * guards, and `lanes-artifact://lanes/agent.js` for the agent.
 *
 * Every response carries `artifactHeaders`: the policy `artifactCsp` decides —
 * the switch in Settings → Safety read at each request, so it holds from the
 * next reload — `Cache-Control: no-store`, so a reload is a read of the file
 * as it is now, and no referrer. A path that is refused is a 404 with no body, the same as one that is
 * not there: a page learns nothing from asking.
 */

/**
 * Before `ready`, or the scheme is not one a page may be loaded from: standard,
 * so a page's relative addresses resolve against it as they would on a web
 * server; secure, so a page is not "mixed content" for asking it.
 */
export function registerArtifactScheme(): void {
  // One call for every scheme: electron takes the list once. The second is a
  // note's pictures, sounds and films (media.ts), streamed so a film can seek;
  // the third a plugin's screens (plugins.ts).
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true } },
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true } },
    { scheme: PLUGIN_SCHEME, privileges: { standard: true, secure: true } }
  ])
}

/**
 * What each artifact's page loaded beside it, by the page's vault path: the
 * files whose change is a change to the artifact. Kept as main serves them —
 * a page served starts its own list, and what is served after it until the
 * next page is its. Only one artifact is on screen at a time (the note pane's
 * tab in front), so the page served last is the one asking. A page that loads
 * a file late, after another page has been served, is not heard about here:
 * its reload waits for its own page or an earlier file to change.
 */
const served = new Map<string, Set<string>>()
let current: string | null = null

const refused = (): Response => new Response(null, { status: 404 })

/**
 * Answers the scheme, once the app is ready. `agent` is the agent's script as
 * the bundle holds it; `web` is the switch, asked at every request.
 */
export function serveArtifacts(opts: { agent: string; web: () => Promise<boolean> }): void {
  protocol.handle(SCHEME, async (req) => {
    let u: URL
    try {
      u = new URL(req.url)
    } catch {
      return refused()
    }
    const headers = async (type: string): Promise<Record<string, string>> => artifactHeaders(type, await opts.web())
    if (u.host === 'lanes') {
      if (u.pathname !== '/agent.js') return refused()
      return new Response(opts.agent, { headers: await headers('text/javascript; charset=utf-8') })
    }
    const asked = vaultPathOfUrl(req.url)
    if (asked === null) return refused()
    const page = isArtifactPath(asked)
    const rel = page ? artifactPath(asked) : assetPath(asked)
    const type = rel === null ? null : typeOf(rel)
    if (rel === null || type === null) return refused()
    let body: Buffer
    try {
      body = await readFile(join(VAULT, rel))
    } catch {
      return refused()
    }
    if (page) {
      current = rel
      served.set(rel, new Set())
      return new Response(withAgent(body.toString('utf8')), { headers: await headers(type) })
    }
    if (current) served.get(current)?.add(rel)
    return new Response(new Uint8Array(body), { headers: await headers(type) })
  })
}

/** What the window shows of an artifact before its page has said anything: its title, from the file, and when. */
export async function artifactInfo(path: string): Promise<ArtifactInfo | null> {
  const rel = artifactPath(path)
  if (rel === null) return null
  try {
    const full = join(VAULT, rel)
    const [raw, st] = await Promise.all([readFile(full, 'utf8'), stat(full)])
    if (!st.isFile()) return null
    const cut = rel.lastIndexOf('/')
    return {
      path: rel,
      title: titleOfHtml(raw) ?? nameOf(rel),
      folder: cut === -1 ? '.' : rel.slice(0, cut),
      edited: st.mtimeMs,
      created: st.birthtimeMs
    }
  } catch {
    return null
  }
}

/**
 * Whether the artifact at `path` is the page the window's frame shows now —
 * not another artifact a link inside it led the frame to. `frames` are the
 * window's frames' addresses, as main read them (`framesOf`). What a page
 * hands the window is taken only for the page the tab opened.
 */
export function artifactShown(path: string, frames: readonly string[]): boolean {
  const rel = artifactPath(path)
  return rel !== null && frameServes(frames, rel)
}

/** A page's file name, for when it says no title of its own. */
export function nameOf(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1)
}

/**
 * The newest mtime of an artifact: its page, and every file main served for
 * it — the one number the window's poll compares. Null when the page is gone
 * or is no artifact.
 */
export async function artifactMtime(path: string): Promise<number | null> {
  const rel = artifactPath(path)
  if (rel === null) return null
  let newest: number
  try {
    newest = (await stat(join(VAULT, rel))).mtimeMs
  } catch {
    return null
  }
  for (const f of served.get(rel) ?? []) {
    // A file that has gone since it was served is a change too, but there is
    // nothing to stat: the page's reload finds out what it does without it.
    if (assetPath(f) === null) continue
    try {
      newest = Math.max(newest, (await stat(join(VAULT, f))).mtimeMs)
    } catch {
      /* gone between the guard and the stat */
    }
  }
  return newest
}

/**
 * The page's source, opened as text in the Mac's text editor — the road
 * locate.ts takes for a script (`open -t`), so the page is read, never run.
 */
export function openArtifactSource(path: string): Promise<boolean> {
  const rel = artifactPath(path)
  if (rel === null) return Promise.resolve(false)
  return new Promise((done) => execFile('open', ['-t', join(VAULT, rel)], (err) => done(!err)))
}

/* ---------- an artifact's comments ---------- */

/**
 * AN ARTIFACT'S COMMENTS ARE KEPT BESIDE THE VAULT'S NOTES, NOT IN THE PAGE:
 * one folder for the whole vault, `.lanes/comments/`, with each artifact's
 * file at its own path under it (`sidecarPathOf`). The path is main's to
 * derive, from an artifact's path that `artifactPath` allowed; the window
 * never names a sidecar. A file that does not read as one is never written
 * over — the window is told so, and shows nothing — and every change to one
 * file waits for the change before it, so the newest lands last.
 */
const writes = new Map<string, Promise<unknown>>()

/** Runs `fn` after every write already waiting on this sidecar, and holds the next one for it. */
function inTurn<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (writes.get(key) ?? Promise.resolve()).then(fn)
  writes.set(key, run)
  void run.finally(() => {
    if (writes.get(key) === run) writes.delete(key)
  })
  return run
}

/**
 * A folder of Lanes' own under the vault, made only where it is the vault's
 * own: the nearest folder on the way that is there is made real first, and a
 * `.lanes` that is a link out of the vault makes nothing at all. False when it
 * could not be, or turned out to be elsewhere once made.
 */
async function makeInside(dir: string): Promise<boolean> {
  if (!(await couldMakeInside(dir))) return false
  await mkdir(dir, { recursive: true })
  return inside(dir)
}

/** Whether `makeInside` would make `dir`: the nearest folder on the way that is there is the vault, or inside it. */
async function couldMakeInside(dir: string): Promise<boolean> {
  let there = dir
  while (!(await stat(there).then(() => true, () => false))) there = dirname(there)
  return there === VAULT || inside(there)
}

/** Whether a path that is there is inside the vault once every link is followed — not the vault itself. */
async function inside(p: string): Promise<boolean> {
  const r = relative(await realpath(VAULT), await realpath(p))
  return Boolean(r) && r !== '..' && !r.startsWith('../') && !isAbsolute(r)
}

/**
 * A file of Lanes' own written whole: to a file beside it, then renamed over
 * it, so it is never half written, in a folder `makeInside` made. False when
 * it could not be.
 */
async function writeWhole(file: string, text: string): Promise<boolean> {
  const dir = dirname(file)
  try {
    if (!(await makeInside(dir))) return false
    const work = join(dir, `.${randomBytes(4).toString('hex')}.tmp`)
    try {
      await writeFile(work, text, { flag: 'wx' })
      await rename(work, file)
    } catch (err) {
      await unlink(work).catch(() => undefined)
      throw err
    }
    return true
  } catch {
    return false
  }
}

/** A sidecar written whole (`writeWhole`). */
function writeSidecar(file: string, sidecar: Sidecar): Promise<boolean> {
  return writeWhole(file, `${JSON.stringify(sidecar, null, 2)}\n`)
}

/** The sidecar's own path, and its raw text — null where there is none. */
async function sidecarOf(rel: string): Promise<{ file: string; raw: string | null } | 'bad'> {
  const file = join(VAULT, sidecarPathOf(rel))
  try {
    return { file, raw: await readFile(file, 'utf8') }
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'ENOENT' ? { file, raw: null } : 'bad'
  }
}

/** An artifact's comments, as its sidecar holds them. Null for a path that is no artifact. */
export async function artifactComments(path: string): Promise<ArtifactComments | null> {
  const rel = artifactPath(path)
  if (rel === null) return null
  const got = await sidecarOf(rel)
  if (got === 'bad') return { ok: false, reason: 'unreadable' }
  const sidecar = readSidecar(got.raw, rel)
  return sidecar === 'bad' ? { ok: false, reason: 'unreadable' } : { ok: true, comments: sidecar.comments }
}

/**
 * One change to an artifact's comments — add, edit, send, resolve — read by
 * `readCommentOp`, done in turn, and written whole: to a file beside the
 * sidecar, then renamed over it, so a sidecar is never half written. Its
 * folders are made as needed, and only where they are the vault's own: a
 * `.lanes` that is a link out of the vault is refused, nothing written.
 */
export function changeArtifactComments(path: string, raw: unknown): Promise<ArtifactComments> {
  const rel = artifactPath(path)
  const op = readCommentOp(raw)
  if (rel === null || op === null) return Promise.resolve({ ok: false, reason: 'refused' })
  return inTurn(sidecarPathOf(rel), async (): Promise<ArtifactComments> => {
    const got = await sidecarOf(rel)
    if (got === 'bad') return { ok: false, reason: 'unreadable' }
    const was = readSidecar(got.raw, rel)
    if (was === 'bad') return { ok: false, reason: 'unreadable' }
    const next = applyCommentOp(was, op, Date.now(), () => randomBytes(6).toString('hex'))
    if (next === null) return { ok: false, reason: 'gone' }
    if (!(await writeSidecar(got.file, next))) return { ok: false, reason: 'refused' }
    return { ok: true, comments: next.comments }
  })
}

/* ---------- every artifact's comments, for ⌘K ---------- */

/**
 * The vault path whose comments a sidecar holds, read off the sidecar's own
 * place under `.lanes/comments/` — or null for a file there that names no
 * page a vault could hold.
 */
function pageOfSidecar(rel: string): string | null {
  if (!rel.endsWith('.json')) return null
  const page = rel.slice(0, -'.json'.length)
  return isArtifactPath(page) && vaultPath(page) === page && walked(page) ? page : null
}

/** Every sidecar there is, by the page it is for. */
async function sidecars(): Promise<string[]> {
  const top = join(VAULT, '.lanes', 'comments')
  const out: string[] = []
  const walk = async (dir: string): Promise<void> => {
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const full = join(dir, e.name)
      if (e.isDirectory()) await walk(full)
      else if (e.isFile()) {
        const page = pageOfSidecar(relative(top, full))
        if (page) out.push(page)
      }
      if (out.length >= 2000) return
    }
  }
  await walk(top)
  return out
}

/**
 * Every artifact's comments that match a query — all of them with none — as
 * ⌘K's COMMENTS lists them beside a note's. A comment whose artifact is gone —
 * moved or deleted outside Lanes, its comments left at the old path — is
 * listed too, marked so: it can be attached to the artifact in front.
 */
export async function searchArtifactComments(query: string, limit = 60): Promise<CommentHit[]> {
  const q = parseQuery(query)
  const hits: { hit: CommentHit; score: number }[] = []
  for (const page of await sidecars()) {
    const got = await sidecarOf(page)
    if (got === 'bad') continue
    const sidecar = readSidecar(got.raw, page)
    if (sidecar === 'bad') continue
    const info = await artifactInfo(page)
    const title = info?.title ?? nameOf(page)
    const cut = page.lastIndexOf('/')
    const kept = info === null && (await stateFolderInside(page)) && typeof (await keptOf(page)).json === 'string'
    for (const c of sidecar.comments) {
      const about = quoteLine(c.anchor, 80) || null
      const score = q.empty ? 1 : rank(q, fold(`${c.text} ${about ?? ''} ${title} ${page}`))
      if (!score) continue
      hits.push({
        hit: {
          path: page,
          title,
          folder: cut === -1 ? '.' : page.slice(0, cut),
          text: c.text,
          anchor: about,
          from: 0,
          edited: c.at,
          artifact: { id: c.id, orphan: info === null, ...(kept ? { kept: true } : {}) }
        },
        score
      })
    }
  }
  return hits
    .sort((a, b) => b.score - a.score || b.hit.edited - a.hit.edited)
    .slice(0, limit)
    .map(({ hit }) => hit)
}

/**
 * An orphan's comments, attached to an artifact: `from` is the path an
 * artifact used to have — a page's path the vault could hold, that is no
 * artifact now, with comments still kept under it — and `to` an artifact.
 * Its comments join `to`'s, keeping their ids where they are free, and the
 * orphan's file goes; both files are changed in their turn. A `to` whose file
 * does not read is not written over.
 */
export async function reattachArtifactComments(from: string, to: string): Promise<ArtifactComments> {
  const orphan = typeof from === 'string' ? vaultPath(from) : null
  const target = artifactPath(to)
  if (!orphan || !isArtifactPath(orphan) || !walked(orphan) || artifactPath(orphan) !== null || !target || target === orphan) {
    return { ok: false, reason: 'refused' }
  }
  return inTurn(sidecarPathOf(orphan), () =>
    inTurn(sidecarPathOf(target), async (): Promise<ArtifactComments> => {
      const left = await sidecarOf(orphan)
      if (left === 'bad' || left.raw === null) return { ok: false, reason: 'gone' }
      const moving = readSidecar(left.raw, orphan)
      const here = await sidecarOf(target)
      if (moving === 'bad' || here === 'bad') return { ok: false, reason: 'unreadable' }
      const was = readSidecar(here.raw, target)
      if (was === 'bad') return { ok: false, reason: 'unreadable' }
      const taken = new Set(was.comments.map((c) => c.id))
      const comments = [
        ...was.comments,
        ...moving.comments.map((c) => (taken.has(c.id) ? { ...c, id: randomBytes(6).toString('hex') } : c))
      ]
      if (!(await writeSidecar(here.file, { ...was, comments }))) return { ok: false, reason: 'refused' }
      await unlink(left.file).catch(() => undefined)
      await carryState(orphan, target)
      return { ok: true, comments }
    })
  )
}

/**
 * What a gone page kept, carried to the artifact its comments were attached
 * to — only when that artifact keeps nothing of its own, and only a file that
 * reads as one; else it stays where it was. Moved, never copied: written at
 * the new path, then the old one taken away.
 */
function carryState(from: string, to: string): Promise<void> {
  return inTurn(statePathOf(from), () =>
    inTurn(statePathOf(to), async () => {
      if (stateWaiting.has(to) || !(await stateFolderInside(from))) return
      const left = await keptOf(from)
      if (typeof left.json !== 'string' || left.json === 'bad') return
      if ((await stateFolderInside(to)) && (await keptOf(to)).json !== null) return
      if (await writeWhole(join(VAULT, statePathOf(to)), stateFile(to, new Date().toISOString(), left.json))) {
        await unlink(join(VAULT, statePathOf(from))).catch(() => undefined)
      }
    })
  )
}

/* ---------- what a page asks done ---------- */

/**
 * A PAGE'S ACTS ARE WRITTEN DOWN, NEVER DONE. One line for each in the
 * artifact's own action log, `.lanes/actions/<its path>.jsonl`, appended for
 * whatever reads it — something outside Lanes, which says how each stands in
 * a status file beside it (`.status.json`, the reader's, read here and never
 * written). The path is main's to derive, from an artifact's path that
 * `artifactPath` allowed and that the window's frame shows now; the page
 * names no path, no id and no time. See docs/artifacts.md, *Acting from the
 * page*. Here, too: when each artifact's acts of the last minute were taken,
 * by its path.
 */
const actTimes = new Map<string, number[]>()

/**
 * A file of Lanes' own folders, opened without following a link at its end
 * and only when it is one plain file: no folder, no device, and no second name
 * for a file elsewhere (a hard link). `flags` as `open` takes them.
 */
async function openPlain(file: string, flags: number): Promise<Awaited<ReturnType<typeof open>> | null> {
  let fh: Awaited<ReturnType<typeof open>>
  try {
    // Never waiting, either: a pipe in its place is opened, found no file and shut.
    fh = await open(file, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o644)
  } catch (err) {
    // A link (ELOOP; EMLINK on some systems) or a folder in its place.
    if (['ELOOP', 'EMLINK', 'EISDIR', 'ENOTDIR'].includes((err as NodeJS.ErrnoException)?.code ?? '')) return null
    throw err
  }
  const st = await fh.stat()
  if (st.isFile() && st.nlink === 1) return fh
  await fh.close()
  return null
}

/**
 * A file of Lanes' own folders, to read: opened without following a link at
 * its end, only as one plain file of at most `max` bytes, never waiting on a
 * pipe. Its size and time as a mark, and its text — `none` and null where
 * there is none; null text and 'bad' where it is something else.
 */
async function readPlain(file: string, max: number): Promise<{ mark: string; raw: string | null | 'bad' }> {
  let fh: Awaited<ReturnType<typeof open>>
  try {
    fh = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'ENOENT' ? { mark: 'none', raw: null } : { mark: 'bad', raw: 'bad' }
  }
  try {
    const st = await fh.stat()
    const mark = `${st.size}.${st.mtimeMs}`
    if (!st.isFile() || st.nlink !== 1 || st.size > max) return { mark, raw: 'bad' }
    return { mark, raw: await fh.readFile('utf8') }
  } catch {
    return { mark: 'bad', raw: 'bad' }
  } finally {
    await fh.close()
  }
}

/** The reader's status file, as it reads: none, its statuses, or 'bad' — a link, too big, or not one. */
async function statusOf(rel: string): Promise<{ mark: string; status: ReturnType<typeof readStatus> }> {
  const got = await readPlain(join(VAULT, statusPathOf(rel)), STATUS_MAX)
  return { mark: got.mark, status: got.raw === 'bad' ? 'bad' : readStatus(got.raw) }
}

/**
 * One act of a page, written down. Refused unless the artifact is one and its
 * page is the one the window's frame shows (`frames`, as main read them); the
 * intent read by `readIntent` from the JSON the agent made, or refused saying
 * which field; at most 60 a minute for one artifact. Then, in turn on that
 * log: opened to append, never through a link and only as one plain file, in
 * a folder made inside the vault; at 1 MiB, written again whole without the
 * lines its reader has settled — and `full`, the log as it was, when that
 * makes no room; then one line, with an id and a time of main's own.
 */
export function actOnArtifact(path: string, raw: unknown, frames: readonly string[]): Promise<Acted> {
  const rel = artifactPath(path)
  if (rel === null || !frameServes(frames, rel)) return Promise.resolve({ ok: false, reason: 'refused' })
  if (typeof raw !== 'string') return Promise.resolve({ ok: false, reason: 'invalid' })
  if (raw.length > INTENT_MAX) return Promise.resolve({ ok: false, reason: 'too-long' })
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return Promise.resolve({ ok: false, reason: 'invalid' })
  }
  const read = readIntent(parsed)
  if (!read.ok) return Promise.resolve(read)
  const now = Date.now()
  const times = (actTimes.get(rel) ?? []).filter((t) => now - t < 60_000)
  if (times.length >= ACTS_PER_MINUTE) {
    actTimes.set(rel, times)
    return Promise.resolve({ ok: false, reason: 'too-fast' })
  }
  times.push(now)
  actTimes.set(rel, times)
  const intent = read.intent
  return inTurn(actionsPathOf(rel), async (): Promise<Acted> => {
    const file = join(VAULT, actionsPathOf(rel))
    const dir = dirname(file)
    const id = randomBytes(6).toString('hex')
    const at = new Date(now).toISOString()
    const line = actLine(intent, id, at, rel)
    const weight = Buffer.byteLength(line)
    try {
      if (!(await makeInside(dir))) return { ok: false, reason: 'refused' }
      const fh = await openPlain(file, constants.O_RDWR | constants.O_APPEND | constants.O_CREAT)
      if (!fh) return { ok: false, reason: 'refused' }
      try {
        const { size } = await fh.stat()
        // A last line left without its end — a write cut short — is ended
        // first, so it spoils only itself and never the line after it.
        const last = Buffer.alloc(1)
        if (size) await fh.read(last, 0, 1, size - 1)
        const end = size && last[0] !== 0x0a ? '\n' : ''
        if (size + end.length + weight <= ACTIONS_LOG_MAX) {
          await fh.write(end + line)
          return { ok: true, id, at }
        }
        const { status } = await statusOf(rel)
        if (status === 'bad') return { ok: false, reason: 'full' }
        let kept = shortenLog(await fh.readFile('utf8'), status)
        if (kept && !kept.endsWith('\n')) kept += '\n'
        if (Buffer.byteLength(kept) + weight > ACTIONS_LOG_MAX) return { ok: false, reason: 'full' }
        const work = join(dir, `.${randomBytes(4).toString('hex')}.tmp`)
        try {
          await writeFile(work, kept + line, { flag: 'wx' })
          await rename(work, file)
        } catch (err) {
          await unlink(work).catch(() => undefined)
          throw err
        }
        return { ok: true, id, at }
      } finally {
        await fh.close()
      }
    } catch {
      return { ok: false, reason: 'failed' }
    }
  })
}

/**
 * How a page's acts stand, for the window's tick: refused (null) unless the
 * artifact is one and the frame shows it, as an act is. `stamp` is what the
 * window last had — the log's and the status file's size and time; while
 * neither has moved, main says so and reads nothing more. Else each act, the
 * newest 500, with what its reader's status file says of it, and how many in
 * all and how many it has yet to settle. Nothing is made: no log, no
 * folder, or one that is not the vault's own, is no acts.
 */
export async function artifactActs(path: string, stamp: unknown, frames: readonly string[]): Promise<ActsAnswer | null> {
  const rel = artifactPath(path)
  if (rel === null || !frameServes(frames, rel)) return null
  const none: ActsAnswer = stamp === 'none' ? { stamp, same: true } : { stamp: 'none', acts: [], total: 0, waiting: 0, unreadable: false }
  const file = join(VAULT, actionsPathOf(rel))
  try {
    if (!(await inside(dirname(file)))) return none
  } catch {
    return none
  }
  const log = await readPlain(file, ACTIONS_LOG_MAX + 64 * 1024)
  if (log.raw === null || log.raw === 'bad') return none
  const { mark, status } = await statusOf(rel)
  const now = `${log.mark}/${mark}`
  if (now === stamp) return { stamp: now, same: true }
  const acts = readLog(log.raw)
  const settled = status === 'bad' ? new Map() : status
  return {
    stamp: now,
    acts: actsWithStatus(acts, settled),
    total: acts.length,
    waiting: acts.filter((a) => !settled.has(a.id)).length,
    unreadable: status === 'bad'
  }
}

/**
 * An artifact's action log, opened as text in the Mac's text editor — the
 * road a page's source takes. Only the log main derives, when it is there and
 * one plain file inside the vault.
 */
export async function openArtifactActs(path: string): Promise<boolean> {
  const rel = artifactPath(path)
  if (rel === null) return false
  const file = join(VAULT, actionsPathOf(rel))
  try {
    if (!(await inside(dirname(file)))) return false
  } catch {
    return false
  }
  const got = await readPlain(file, ACTIONS_LOG_MAX + 64 * 1024)
  if (got.raw === null || got.raw === 'bad') return false
  return new Promise((done) => execFile('open', ['-t', file], (err) => done(!err)))
}

/* ---------- what a page keeps ---------- */

/**
 * WHAT A PAGE KEEPS, kept by main: `.lanes/artifact-state/<the artifact's
 * path>.json`, a path main derives, read and written only for the page the
 * frame shows. A set waits up to a second for the next, so a page that keeps
 * its place on every scroll writes once a second at most, the newest value
 * winning; one equal to what is there writes nothing; whatever waits is
 * written before Lanes quits (`flushPageStates`). A file that does not read as
 * one is never written over: `get` answers so, and `set` is refused.
 */
const stateWaiting = new Map<string, { json: string; timer: ReturnType<typeof setTimeout> }>()

/** The state file's text, as `readPlain` reads it: none, its JSON, or 'bad'. */
async function keptOf(rel: string): Promise<{ mark: string; json: string | null | 'bad' }> {
  const got = await readPlain(join(VAULT, statePathOf(rel)), STATE_MAX * 4)
  return { mark: got.mark, json: got.raw === null || got.raw === 'bad' ? got.raw : readStateFile(got.raw) }
}

/** The folder a page's state file is in, when it is there: inside the vault, or nothing is read. */
async function stateFolderInside(rel: string): Promise<boolean> {
  try {
    return await inside(dirname(join(VAULT, statePathOf(rel))))
  } catch {
    return false
  }
}

/** One page's waiting state written — or not, where its file does not read, or already holds it. */
function writeKept(rel: string): Promise<void> {
  return inTurn(statePathOf(rel), async () => {
    const waiting = stateWaiting.get(rel)
    if (!waiting) return
    stateWaiting.delete(rel)
    clearTimeout(waiting.timer)
    const there = await keptOf(rel)
    if (there.json === 'bad' || there.json === waiting.json) return
    await writeWhole(join(VAULT, statePathOf(rel)), stateFile(rel, new Date().toISOString(), waiting.json))
  })
}

/** What the page the frame shows keeps: what waits to be written, else its file — none, or why not. */
export async function getPageState(path: string, frames: readonly string[]): Promise<StateGot> {
  const rel = artifactPath(path)
  if (rel === null || !frameServes(frames, rel)) return { ok: false, reason: 'refused' }
  const waiting = stateWaiting.get(rel)
  if (waiting) return { ok: true, value: JSON.parse(waiting.json) as Record<string, unknown> }
  if (!(await stateFolderInside(rel))) return { ok: true, value: null }
  const { json } = await keptOf(rel)
  if (json === 'bad') return { ok: false, reason: 'unreadable' }
  return { ok: true, value: json === null ? null : (JSON.parse(json) as Record<string, unknown>) }
}

/**
 * Keep this for the page the frame shows, in place of what it kept: read by
 * `readPageState`, refused while its file does not read, then written within
 * a second, the newest set winning.
 */
export async function setPageState(path: string, raw: unknown, frames: readonly string[]): Promise<StateSet> {
  const rel = artifactPath(path)
  if (rel === null || !frameServes(frames, rel)) return { ok: false, reason: 'refused' }
  const read = readPageState(raw)
  if (!read.ok) return read
  try {
    if (!(await couldMakeInside(dirname(join(VAULT, statePathOf(rel)))))) return { ok: false, reason: 'refused' }
  } catch {
    return { ok: false, reason: 'refused' }
  }
  if ((await keptOf(rel)).json === 'bad') return { ok: false, reason: 'unreadable' }
  const waiting = stateWaiting.get(rel)
  if (waiting) waiting.json = read.json
  else stateWaiting.set(rel, { json: read.json, timer: setTimeout(() => void writeKept(rel), STATE_GAP_MS) })
  return { ok: true }
}

/** What a page keeps, as its details say it: how much, none, or that its file does not read. */
export async function pageStateInfo(path: string): Promise<{ bytes: number } | 'unreadable' | null> {
  const rel = artifactPath(path)
  if (rel === null) return null
  const waiting = stateWaiting.get(rel)
  if (waiting) return { bytes: Buffer.byteLength(waiting.json) }
  if (!(await stateFolderInside(rel))) return null
  const { json } = await keptOf(rel)
  return json === 'bad' ? 'unreadable' : json === null ? null : { bytes: Buffer.byteLength(json) }
}

/**
 * What a page keeps, forgotten — a person's *Reset* in its details, asked
 * first there: what waits is dropped and the file taken away. Never a file
 * that does not read as one, which is left for whoever wrote it.
 */
export async function resetPageState(path: string): Promise<boolean> {
  const rel = artifactPath(path)
  if (rel === null) return false
  return inTurn(statePathOf(rel), async () => {
    const waiting = stateWaiting.get(rel)
    if (waiting) clearTimeout(waiting.timer)
    stateWaiting.delete(rel)
    if (!(await stateFolderInside(rel))) return true
    const { json } = await keptOf(rel)
    if (json === 'bad') return false
    if (json !== null) await unlink(join(VAULT, statePathOf(rel)))
    return true
  })
}

/** Every page's waiting state, written now — before Lanes quits. */
export async function flushPageStates(): Promise<void> {
  await Promise.all([...stateWaiting.keys()].map((rel) => writeKept(rel)))
}
