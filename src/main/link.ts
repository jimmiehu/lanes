import { app, safeStorage } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { basename, join } from 'node:path'
export type { LinkStatus } from '../shared/link'
import {
  ATTACH_MAX,
  ATTACH_TYPES,
  INLINE_IMAGE_MAX,
  INLINE_IMAGE_TYPES,
  LINK_PORT,
  LINK_VERSION,
  MEDIA_MAX,
  MEETING_PART_MAX,
  MEETING_TYPES,
  PAGE_FILE_MAX,
  attachmentName,
  fillTranscript,
  isToken,
  meetingName,
  meetingNoteBody,
  meetingWords,
  newNoteParts,
  onTheGoPrompt,
  pageOwner,
  pairingLink,
  phoneAsk,
  phoneEvent,
  phoneMessage,
  phonePageCsp,
  phonePages,
  readAnswer,
  readAttach,
  readMeeting,
  readMeetingPart,
  readNewNote,
  readNoteEdit,
  readPageAct,
  readPageKeep,
  readPageStar,
  readSay,
  readSend,
  readStart,
  readVaultAsk,
  readVoiceNote,
  starPage,
  voiceNoteBody,
  voiceNoteName,
  type LinkStatus,
  type PhoneLinked,
  type PhoneThread
} from '../shared/link'
import { voiceFor } from '../shared/eleven'
import { artifactUrl, isArtifactPath, typeOf } from '../shared/artifacts'
import { actOnArtifact, artifactActs, getPageState, setPageState } from './artifacts'
import { artifactPath, assetPath, listArtifacts, mediaPath } from './notes'
import { pageShots } from './pageShots'
import { chatsOfNote, linkedNotes, linkedPages } from './threadIndex'
import { startOptions } from '../shared/options'
import type {
  AppState,
  Attachment,
  Note,
  NoteEntry,
  SessionSnapshot,
  StartOptions,
  StreamEvent,
  ThreadSummary
} from '../shared/types'
import type { CliSession } from './cli'
import { VAULT } from './config'
import { devEnv } from './dev'
import { isSessionId } from './ipcGuard'
import { receiveRecording, recordingStatus } from './recordings'
import { isRecordingId, readRecording } from '../shared/recordings'

/**
 * SETTINGS → IPHONE: THE PHONE LINK, MAIN'S HALF.
 *
 * Switched on, main starts the link (`link/lanes-link.mjs`) with Electron's
 * own Node and talks to it over its stdin and stdout; the link is what
 * listens, on this Mac's Tailscale address alone, and it asks every request
 * for the phone's key. Lanes' own code still imports no network module
 * (checks/no-network.mjs): this file starts a program and reads lines.
 *
 * What the phone asks lands here as an op, and is answered with the same
 * functions the window uses — the thread list, a transcript, a send, a yes to
 * a Guarded question, a note, a line read in the ElevenLabs voice. What a
 * request may say is read by src/shared/link.ts before anything is done.
 *
 * THE KEY is 32 random bytes, kept like the ElevenLabs key: encrypted with
 * safeStorage in a file beside the state file. The window is handed it, in
 * the pairing link it draws as a QR code; *Pair another iPhone* makes a new
 * one, and the phone that had the old one is cut off at once.
 */

const KEY_FILE = (): string => join(app.getPath('userData'), 'phone-link.key')
/** Meetings from the phone: pieces of recordings on their way, and which meetings are filed where. */
const MEETINGS = (): string => join(app.getPath('userData'), 'phone-meetings')
const SCRIPT = (): string =>
  app.isPackaged ? join(process.resourcesPath, 'link', 'lanes-link.mjs') : join(app.getAppPath(), 'link', 'lanes-link.mjs')

/** How much of a thread the phone is sent: the end, which is what it reads. */
const LAST_MESSAGES = 80
const MAX_THREADS = 80
const MAX_NOTES = 500

export interface LinkDeps {
  state(): Promise<AppState>
  threads(): Promise<ThreadSummary[]>
  thread(id: string): Promise<SessionSnapshot | null>
  session(id: string): CliSession | undefined
  sessionFor(opts: StartOptions): CliSession
  /** Another process holds this thread (the Claude app's phone session, a terminal). */
  heldElsewhere(id: string): Promise<boolean>
  /** A new thread from the phone, with its words: offered on the Mac until it is opened there (fromPhone.ts). */
  started(id: string, text: string): Promise<void>
  /** A new thread from the phone, filed into a lane: kept, and the window told. */
  file(id: string, lane: string): Promise<void>
  /**
   * A turn the phone asked for is done: the thread is named the way the window
   * names one (Haiku, from the exchange that opened it) unless it has a name.
   */
  name(id: string): Promise<void>
  listNotes(): Promise<NoteEntry[]>
  readNote(path: string): Promise<Note | null>
  createNote(name: string, into: string): Promise<{ ok: boolean; path?: string; reason?: string }>
  /** With `base`, refused as 'conflict' when the note changed since that mtime. */
  writeNote(path: string, body: string, base?: number): Promise<{ ok: boolean; reason?: string; edited?: number; path?: string }>
  /** A photo or a recording from the phone, in `attachments/` in `folder`: its vault path. */
  saveAttachment(folder: string, name: string, bytes: Uint8Array): Promise<{ ok: boolean; path?: string; reason?: string }>
  say(req: unknown): Promise<{ audio: Uint8Array } | { trouble: string; detail?: string }>
  /** The stars, changed from the phone: kept, and the window told. */
  setMarks(marks: string[]): Promise<void>
  /** Settings → iPhone is told where the link stands. */
  changed(status: LinkStatus): void
}

interface Args {
  thread: string | null
  body: unknown
  query: Record<string, string>
}

type Answer =
  | { ok: true; status?: number; data?: unknown; audio?: string; bytes?: string; type?: string; headers?: Record<string, string> }
  | { ok: false; status: number; error: string }

let deps: LinkDeps | null = null
/**
 * Threads the phone started or wrote into, waiting for their turn to be done
 * so they can be named. The window names a thread when a turn finishes in one
 * of its tabs, and a thread started on the phone is in none — so it kept the
 * opening line of its first message for a name, on the phone and in the rail.
 */
const toName = new Set<string>()
let child: ChildProcessWithoutNullStreams | null = null
let token: string | null = null
let status: LinkStatus = { state: 'off', host: null, port: LINK_PORT, phones: 0, pairing: null, detail: '' }
let restarts = 0
let restartTimer: NodeJS.Timeout | null = null

/* ---------- the key ---------- */

function canKeep(): boolean {
  if (process.platform === 'linux' && devEnv('LANES_PLAIN_KEYS')) safeStorage.setUsePlainTextEncryption(true)
  return safeStorage.isEncryptionAvailable()
}

async function readToken(): Promise<string | null> {
  try {
    if (!canKeep()) return null
    const t = safeStorage.decryptString(await readFile(KEY_FILE()))
    return isToken(t) ? t : null
  } catch {
    return null
  }
}

async function newToken(): Promise<string | null> {
  if (!canKeep()) return null
  const t = randomBytes(32).toString('base64url')
  await writeFile(KEY_FILE(), safeStorage.encryptString(t), { mode: 0o600 })
  return t
}

/** What this Mac is called on the phone: its name without `.local`. */
function macName(): string {
  return hostname().replace(/\.local$/i, '').slice(0, 60) || 'Mac'
}

/* ---------- the program ---------- */

function setStatus(patch: Partial<LinkStatus>): void {
  status = { ...status, ...patch }
  status.pairing =
    status.state === 'listening' && status.host && token
      ? pairingLink({ host: status.host, port: status.port, token, name: macName() })
      : null
  deps?.changed({ ...status })
}

function write(o: unknown): void {
  try {
    child?.stdin.write(JSON.stringify(o) + '\n')
  } catch {
    /* gone; its exit says so */
  }
}

async function start(): Promise<void> {
  if (!deps || child) return
  const st = await deps.state()
  token = (await readToken()) ?? (await newToken())
  if (!token) {
    setStatus({ state: 'no-key', detail: 'this Mac cannot keep a key safely' })
    return
  }
  const port = Number(devEnv('LANES_LINK_PORT')) || st.phoneLink?.port || LINK_PORT
  setStatus({ state: 'starting', host: null, port, phones: 0, detail: '' })
  // Electron's own Node: nothing to install, and the same one the app ships.
  // An environment of its own, with nothing of the shell's in it.
  const c = spawn(process.execPath, [SCRIPT()], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ELECTRON_RUN_AS_NODE: '1', PATH: '/usr/bin:/bin' }
  })
  child = c
  let buf = ''
  c.stdout.setEncoding('utf8').on('data', (chunk: string) => {
    buf += chunk
    let nl: number
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      if (line.trim()) void heard(line)
    }
  })
  c.stderr.resume()
  c.on('error', () => undefined)
  c.on('exit', () => {
    if (child !== c) return
    child = null
    // Switched off is quiet. Gone on its own, it is started again, a few times.
    if (status.state === 'off') return
    setStatus({ state: 'failed', host: null, phones: 0, detail: 'the link stopped' })
    if (restarts < 5) {
      restarts += 1
      restartTimer = setTimeout(() => {
        restartTimer = null
        void start()
      }, 3000 * restarts)
    }
  })
  write({ t: 'init', token, port, host: devEnv('LANES_LINK_LOOPBACK') ? 'loopback' : 'tailnet' })
}

function stop(): void {
  if (restartTimer) clearTimeout(restartTimer)
  restartTimer = null
  const c = child
  child = null
  setStatus({ state: 'off', host: null, phones: 0, detail: '' })
  if (c) {
    try {
      c.stdin.end(JSON.stringify({ t: 'stop' }) + '\n')
    } catch {
      /* already gone */
    }
    setTimeout(() => c.kill(), 1000).unref()
  }
}

async function heard(line: string): Promise<void> {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  if (msg.t === 'listening') {
    restarts = 0
    setStatus({ state: 'listening', host: typeof msg.host === 'string' ? msg.host : null, detail: '' })
  } else if (msg.t === 'trouble') {
    const why = msg.why === 'no-tailscale' || msg.why === 'port-taken' ? msg.why : 'failed'
    setStatus({ state: why, host: null, phones: 0, detail: typeof msg.detail === 'string' ? msg.detail : '' })
  } else if (msg.t === 'phones') {
    setStatus({ phones: typeof msg.n === 'number' ? msg.n : 0 })
  } else if (msg.t === 'req' && typeof msg.id === 'number' && typeof msg.op === 'string') {
    const a = (msg.args ?? {}) as Args
    let answer: Answer
    try {
      answer = await handle(msg.op, {
        thread: typeof a.thread === 'string' ? a.thread : null,
        body: a.body,
        query: a.query && typeof a.query === 'object' ? a.query : {}
      })
    } catch (err) {
      answer = { ok: false, status: 500, error: String(err).slice(0, 200) }
    }
    write({ t: 'res', id: msg.id, ...answer })
  }
}

/* ---------- what the phone asks ---------- */

const refuse = (status: number, error: string): Answer => ({ ok: false, status, error })

/* ---------- what the phone sent already ---------- */

/**
 * What the phone sent, by the phone's own id for each thing (a note, a message, a
 * photo, a save), and what came of it: kept on disk, the newest 2,000. The phone
 * keeps what it makes while the Mac is away and sends it when it is back; an answer
 * lost on the way (the link dropped, the Mac asleep mid-answer) has it sent again,
 * days later perhaps, across a restart. Sent again, it is answered as it was the
 * first time and done no second time.
 */
type Sent = { op: string; path?: string; id?: string; edited?: number; at: number }
const SENT = (): string => join(app.getPath('userData'), 'phone-sent.json')
const SENT_KEEP = 2000
let sent: Map<string, Sent> | null = null
let sentWriting: Promise<void> = Promise.resolve()

async function sentList(): Promise<Map<string, Sent>> {
  if (sent) return sent
  const got = new Map<string, Sent>()
  try {
    const raw = JSON.parse(await readFile(SENT(), 'utf8')) as unknown
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw as Record<string, Sent>)) {
        if (v && typeof v === 'object' && typeof v.op === 'string') got.set(k, v)
      }
    }
  } catch {
    /* none yet, or unreadable: start again */
  }
  sent ??= got
  return sent
}

/** What came of the thing the phone sent as `id` before, for the same `op`; null when it is new. */
async function sentBefore(op: string, id: string | null): Promise<Sent | null> {
  if (!id) return null
  const s = (await sentList()).get(id)
  return s && s.op === op ? s : null
}

/** Done: kept, so that the same thing sent again is answered and not done twice. */
async function rememberSent(id: string | null, s: Omit<Sent, 'at'>): Promise<void> {
  if (!id) return
  const list = await sentList()
  list.delete(id)
  list.set(id, { ...s, at: Date.now() })
  while (list.size > SENT_KEEP) list.delete(list.keys().next().value as string)
  const text = JSON.stringify(Object.fromEntries(list))
  // One write at a time, whole or not at all.
  sentWriting = sentWriting.then(async () => {
    try {
      const tmp = `${SENT()}.tmp`
      await writeFile(tmp, text)
      await rename(tmp, SENT())
    } catch {
      /* kept in memory; written with the next */
    }
  })
  await sentWriting
}

/** A thread's lane as the window files it: by hand first, then by the notes it touched. */
function laneOf(st: AppState, t: ThreadSummary): string | null {
  const own = st.laneOverrides?.[t.root] ?? t.lane
  return own && st.lanes.some((l) => l.id === own) ? own : null
}

function phoneThread(st: AppState, t: ThreadSummary): PhoneThread {
  const s = deps?.session(t.id)
  const q = s?.question
  return {
    id: t.id,
    title: st.titleOverrides?.[t.id] ?? t.title,
    lane: laneOf(st, t),
    touched: t.touched,
    working: s?.working ?? false,
    asks: q ? phoneAsk(q) : null,
    waiting: t.waiting
  }
}

/** The options a send from the phone runs with: the thread's own model and effort, the app's safety and tools. */
function optionsFor(st: AppState, id: string, fresh: boolean, onTheGo: boolean): StartOptions {
  const own = st.threadSettings?.[id]
  return startOptions(
    st,
    { model: own?.model ?? st.defaultModel, effort: own?.effort ?? st.defaultEffort },
    { sessionId: id, fresh, onTheGo: onTheGo ? onTheGoPrompt(st.phoneLink?.rule) : undefined }
  )
}

/**
 * The photos among the files a message from the phone names, as pictures for
 * Claude: the words already name every file by its vault path (so the thread
 * can read a PDF, or file a photo somewhere), and a photo is shown as well, as
 * one pasted on the Mac is. Read from the vault as a note's embed is found; one
 * that is gone, too large, or not one of the four the model takes stays named only.
 */
async function phonePictures(files: string[]): Promise<Attachment[] | undefined> {
  const out: Attachment[] = []
  for (const f of files) {
    const ext = f.slice(f.lastIndexOf('.') + 1).toLowerCase()
    const mediaType = INLINE_IMAGE_TYPES[ext]
    if (!mediaType) continue
    const rel = mediaPath(f, null)
    if (rel === null) continue
    try {
      const full = join(VAULT, rel)
      const st = await stat(full)
      if (!st.isFile() || st.size === 0 || st.size > INLINE_IMAGE_MAX) continue
      out.push({ mediaType, data: (await readFile(full)).toString('base64'), name: basename(rel) })
    } catch {
      // Gone since it was kept: named only.
    }
  }
  return out.length ? out : undefined
}

async function handle(op: string, a: Args): Promise<Answer> {
  const d = deps
  if (!d) return refuse(503, 'off')
  const st = await d.state()
  switch (op) {
    case 'hello':
      return {
        ok: true,
        data: {
          version: LINK_VERSION,
          mac: macName(),
          vault: basename(VAULT),
          lanes: st.lanes.map((l) => ({ id: l.id, name: l.name })),
          voice: st.speechEngine === 'elevenlabs' ? 'elevenlabs' : 'device',
          // Recordings are written up here (recordings.ts): the phone sends them whole and lets the Mac do the words.
          recordings: true
        }
      }
    case 'threads': {
      const all = await d.threads()
      // One row per family, as the rail draws them: the thread, not each way it went.
      const rows = all.filter((t) => t.root === t.id).sort((x, y) => y.touched - x.touched).slice(0, MAX_THREADS)
      return { ok: true, data: rows.map((t) => phoneThread(st, t)) }
    }
    case 'thread': {
      if (!isSessionId(a.thread)) return refuse(400, 'id')
      const snap = await d.thread(a.thread)
      const s = d.session(a.thread)
      if (!snap && !s) return refuse(404, 'thread')
      const q = s?.question
      return {
        ok: true,
        data: {
          id: a.thread,
          title: st.titleOverrides?.[a.thread] ?? snap?.title ?? '',
          messages: (snap?.messages ?? []).slice(-LAST_MESSAGES).map(phoneMessage),
          working: s?.working ?? false,
          asks: q ? phoneAsk(q) : null
        }
      }
    }
    case 'start': {
      const ask = readStart(a.body)
      if (!ask) return refuse(400, 'words')
      // Started already, its answer lost on the way: that thread, not a second one.
      const before = await sentBefore('start', ask.id)
      if (before?.id) return { ok: true, data: { id: before.id } }
      const id = randomUUID()
      toName.add(id)
      const s = d.sessionFor(optionsFor(st, id, true, ask.onTheGo))
      if (ask.lane && st.lanes.some((l) => l.id === ask.lane)) await d.file(id, ask.lane)
      s.send(ask.text, undefined, await phonePictures(ask.files))
      await rememberSent(ask.id, { op: 'start', id })
      await d.started(id, ask.text)
      return { ok: true, data: { id } }
    }
    case 'send': {
      if (!isSessionId(a.thread)) return refuse(400, 'id')
      const ask = readSend(a.body)
      if (!ask) return refuse(400, 'words')
      // A thread with no name yet (its first turn was cut short) gets one once this turn is done.
      toName.add(a.thread)
      // Sent already, its answer lost on the way: the thread has these words once.
      if (await sentBefore('send', ask.id)) return { ok: true, data: { id: a.thread } }
      // Not into a thread another process holds: a second writer would part it in two.
      if (!d.session(a.thread)?.pid && (await d.heldElsewhere(a.thread))) return refuse(409, 'elsewhere')
      d.sessionFor(optionsFor(st, a.thread, false, ask.onTheGo)).send(ask.text, undefined, await phonePictures(ask.files))
      await rememberSent(ask.id, { op: 'send', id: a.thread })
      return { ok: true, data: { id: a.thread } }
    }
    case 'answer': {
      if (!isSessionId(a.thread)) return refuse(400, 'id')
      const said = readAnswer(a.body)
      if (!said) return refuse(400, 'answer')
      const s = d.session(a.thread)
      if (!s) return refuse(404, 'thread')
      // Held to the refusal main emitted, by its id (cli.ts `answer`): nothing else the phone says is believed.
      void s.answer({ id: said.id }, said.yes)
      return { ok: true, data: { id: a.thread } }
    }
    case 'stop': {
      if (!isSessionId(a.thread)) return refuse(400, 'id')
      d.session(a.thread)?.interrupt()
      return { ok: true, data: { id: a.thread } }
    }
    case 'notes': {
      const notes = (await d.listNotes()).slice().sort((x, y) => y.edited - x.edited).slice(0, MAX_NOTES)
      return { ok: true, data: notes.map((n) => ({ path: n.path, title: n.title, folder: n.folder, edited: n.edited })) }
    }
    case 'note': {
      const path = a.query.path
      if (typeof path !== 'string' || !path) return refuse(400, 'path')
      const n = await d.readNote(path)
      if (!n) return refuse(404, 'note')
      return { ok: true, data: { path: n.path, title: n.title, folder: n.folder, body: n.body, edited: n.edited, readOnly: n.readOnly } }
    }
    case 'say': {
      const ask = readSay(a.body)
      if (!ask) return refuse(400, 'words')
      // The Mac's voices are the Mac's: the phone reads with its own.
      if (st.speechEngine !== 'elevenlabs') return { ok: true, data: { voice: 'device' } }
      // ElevenLabs is the voice: the language's own, else the other's, as the Mac
      // reads — never the phone's voice in its place. No voice at all is said.
      const voice = voiceFor({ en: st.elevenVoices?.en?.id, de: st.elevenVoices?.de?.id }, ask.lang)
      if (!voice) return refuse(502, 'voice')
      const said = await d.say({ text: ask.text, voiceId: voice, lang: ask.lang, model: st.elevenModel })
      if ('trouble' in said) return refuse(502, said.trouble)
      return { ok: true, audio: Buffer.from(said.audio).toString('base64'), type: 'audio/mpeg' }
    }
    case 'voiceNote': {
      const note = readVoiceNote(a.body)
      if (!note) return refuse(400, 'words')
      const was = await sentBefore('voiceNote', note.id)
      if (was?.path) return { ok: true, data: { path: was.path } }
      const into = st.phoneLink?.notesInto?.trim() || (await inboxOf())
      let name = voiceNoteName(note.at)
      let made = await d.createNote(name, into)
      for (let n = 2; !made.ok && n < 10; n++) {
        name = `${voiceNoteName(note.at)} (${n})`
        made = await d.createNote(name, into)
      }
      if (!made.ok || !made.path) return refuse(409, made.reason ?? 'note')
      const wrote = await d.writeNote(made.path, voiceNoteBody(name, note.text, note.meta, note.at))
      if (!wrote.ok) return refuse(409, wrote.reason ?? 'note')
      await rememberSent(note.id, { op: 'voiceNote', path: made.path })
      return { ok: true, data: { path: made.path } }
    }
    case 'newNote': {
      // A note written on the phone: named by its title (or first line), into the folder
      // it chose, or where voice notes go. A name already taken gets a number.
      const ask = readNewNote(a.body)
      if (!ask) return refuse(400, 'words')
      // Sent again because the answer was lost on the way: the note it already made.
      const before = await sentBefore('newNote', ask.id)
      if (before?.path) return { ok: true, data: { path: before.path } }
      const into = ask.folder ?? (st.phoneLink?.notesInto?.trim() || (await inboxOf()))
      const parts = newNoteParts(ask)
      let name = parts.name
      let made = await d.createNote(name, into)
      for (let n = 2; !made.ok && n < 10; n++) {
        name = `${parts.name} ${n}`
        made = await d.createNote(name, into)
      }
      if (!made.ok || !made.path) return refuse(409, made.reason ?? 'note')
      const wrote = await d.writeNote(made.path, parts.named(name))
      if (!wrote.ok) return refuse(409, wrote.reason ?? 'note')
      await rememberSent(ask.id, { op: 'newNote', path: made.path })
      return { ok: true, data: { path: made.path } }
    }
    case 'noteWrite': {
      // A note changed on the phone: written over the version the phone read, and
      // over no other. A change made since — on the Mac, by a thread, through
      // Dropbox — refuses it, and the phone asks which version stands.
      const ask = readNoteEdit(a.body)
      if (!ask) return refuse(400, 'words')
      // Written already, its answer lost on the way: not a change made since.
      const was = await sentBefore('noteWrite', ask.id)
      if (was?.path) return { ok: true, data: { path: was.path, edited: was.edited ?? Date.now() } }
      const n = await d.readNote(ask.path)
      if (!n) return refuse(404, 'note')
      if (n.readOnly) return refuse(403, 'read-only')
      const wrote = await d.writeNote(n.path, ask.body, ask.base)
      if (!wrote.ok) return refuse(409, wrote.reason === 'conflict' ? 'changed' : (wrote.reason ?? 'note'))
      const edited = wrote.edited ?? Date.now()
      await rememberSent(ask.id, { op: 'noteWrite', path: wrote.path ?? n.path, edited })
      return { ok: true, data: { path: wrote.path ?? n.path, edited } }
    }
    case 'attach': {
      // A photo or a recording for a note: kept in `attachments/` beside it, or,
      // for a note not made yet, beside where it will go.
      const ask = readAttach(a.body)
      if (!ask) return refuse(400, 'file')
      const was = await sentBefore('attach', ask.id)
      if (was?.path) return { ok: true, data: { path: was.path } }
      let folder: string
      if (ask.note) {
        const n = await d.readNote(ask.note)
        if (!n) return refuse(404, 'note')
        folder = n.folder
      } else {
        folder = ask.folder ?? (st.phoneLink?.notesInto?.trim() || (await inboxOf()))
      }
      const bytes = Buffer.from(ask.data, 'base64')
      if (bytes.length === 0) return refuse(400, 'file')
      if (bytes.length > ATTACH_MAX) return refuse(413, 'too-big')
      const kind = ATTACH_TYPES[ask.type]
      // The phone's name for it, as its note embeds it; a name taken gets a number, and the phone mends the embed.
      const saved = await d.saveAttachment(folder, ask.name ?? attachmentName(kind.kind, ask.at, kind.ext), bytes)
      if (!saved.ok || !saved.path) return refuse(409, saved.reason ?? 'file')
      await rememberSent(ask.id, { op: 'attach', path: saved.path })
      return { ok: true, data: { path: saved.path } }
    }
    case 'meetingPart': {
      // A piece of a meeting's recording: kept outside the vault until all of it is here.
      const ask = readMeetingPart(a.body)
      if (!ask) return refuse(400, 'file')
      const bytes = Buffer.from(ask.data, 'base64')
      if (bytes.length === 0) return refuse(400, 'file')
      if (bytes.length > MEETING_PART_MAX) return refuse(413, 'too-big')
      const dir = join(MEETINGS(), ask.id)
      await mkdir(dir, { recursive: true })
      // Whole or not at all: a piece cut off on the way is never taken for one that came.
      const tmp = join(dir, `${ask.index}.part.tmp`)
      await writeFile(tmp, bytes)
      await rename(tmp, join(dir, `${ask.index}.part`))
      return { ok: true, data: { id: ask.id, index: ask.index } }
    }
    case 'meeting': {
      // A meeting: its recording put together from the pieces, checked, kept beside where
      // phone notes go, and a note that embeds it. Sent again with its transcript: that,
      // into the note. Sent twice, it is filed once.
      const ask = readMeeting(a.body)
      if (!ask) return refuse(400, 'meeting')
      const filed = await readFiled()
      let entry = filed[ask.id]
      const into = st.phoneLink?.notesInto?.trim() || (await inboxOf())
      if (!entry) {
        const dir = join(MEETINGS(), ask.id)
        const pieces: Buffer[] = []
        for (let i = 0; i < ask.count; i++) {
          try {
            pieces.push(await readFile(join(dir, `${i}.part`)))
          } catch {
            return refuse(409, 'parts')
          }
        }
        const bytes = Buffer.concat(pieces)
        if (createHash('sha256').update(bytes).digest('hex') !== ask.sha) {
          await rm(dir, { recursive: true, force: true })
          return refuse(409, 'sha')
        }
        const saved = await d.saveAttachment(into, attachmentName('meeting', ask.at, MEETING_TYPES[ask.type]), bytes)
        if (!saved.ok || !saved.path) return refuse(409, saved.reason ?? 'file')
        const made = await newNamed(d, meetingName(ask), into)
        if (!made.path) return refuse(409, made.reason ?? 'note')
        const wrote = await d.writeNote(made.path, meetingNoteBody(made.name, ask, saved.path))
        if (!wrote.ok) return refuse(409, wrote.reason ?? 'note')
        entry = { note: made.path, audio: saved.path, text: meetingWords(ask) !== null, at: Date.now() }
        filed[ask.id] = entry
        await writeFiled(filed)
        await rm(dir, { recursive: true, force: true })
        return { ok: true, data: { path: entry.note, audio: entry.audio } }
      }
      const words = meetingWords(ask)
      if (words !== null && !entry.text) {
        const n = await d.readNote(entry.note)
        if (n?.readOnly) return refuse(403, 'read-only')
        if (n) {
          const wrote = await d.writeNote(n.path, fillTranscript(n.body, words))
          if (!wrote.ok) return refuse(409, wrote.reason ?? 'note')
          entry.note = wrote.path ?? n.path
        } else {
          // Its note was moved or thrown away since: the transcript in a note of its own, with the recording.
          const made = await newNamed(d, `${meetingName(ask)} transcript`, into)
          if (!made.path) return refuse(409, made.reason ?? 'note')
          const wrote = await d.writeNote(made.path, meetingNoteBody(made.name, ask, entry.audio))
          if (!wrote.ok) return refuse(409, wrote.reason ?? 'note')
          entry.note = made.path
        }
        entry.text = true
        filed[ask.id] = entry
        await writeFiled(filed)
      }
      return { ok: true, data: { path: entry.note, audio: entry.audio } }
    }
    case 'recording': {
      // A long voice note or a meeting, all its pieces here: put together, checked,
      // and queued to be written up and filed (recordings.ts). Said twice, done once.
      const ask = readRecording(a.body)
      if (!ask) return refuse(400, 'recording')
      const got = await receiveRecording(ask)
      if (!got.ok) return refuse(got.why === 'off' ? 503 : got.why === 'file' ? 400 : 409, got.why)
      return { ok: true, data: got.status }
    }
    case 'recordingState': {
      // Where a recording stands: the phone lets its copy go once it says filed.
      const id = a.query.id
      if (!isRecordingId(id)) return refuse(400, 'id')
      const s = await recordingStatus(id)
      if (!s) return refuse(404, 'recording')
      return { ok: true, data: s }
    }
    case 'media': {
      // What a note's `![[photo.jpg]]` shows: found as the Mac finds it, beside the note too.
      const target = typeof a.query.path === 'string' ? a.query.path : ''
      const from = typeof a.query.from === 'string' && a.query.from ? a.query.from : null
      const rel = mediaPath(target, from)
      const type = rel === null ? null : typeOf(rel)
      if (rel === null || type === null) return refuse(404, 'media')
      try {
        const full = join(VAULT, rel)
        const st2 = await stat(full)
        if (!st2.isFile()) return refuse(404, 'media')
        if (st2.size > MEDIA_MAX) return refuse(413, 'too-big')
        const body = await readFile(full)
        return { ok: true, bytes: body.toString('base64'), type, headers: { 'x-content-type-options': 'nosniff' } }
      } catch {
        return refuse(404, 'media')
      }
    }
    case 'threadLinked': {
      // The notes and pages a thread worked on: the strip at the top of the thread.
      if (!isSessionId(a.thread)) return refuse(400, 'id')
      const titles = new Map((await listArtifacts()).map((p) => [p.path, p.title]))
      const [notes, made] = await Promise.all([linkedNotes(a.thread), linkedPages(a.thread, new Set(titles.keys()))])
      const out: PhoneLinked[] = [
        ...notes.map((n) => ({ path: n.path, title: n.title, kind: 'note' as const, why: n.why })),
        ...made.map((p) => ({ path: p.path, title: titles.get(p.path) ?? p.path, kind: 'page' as const, why: p.why }))
      ]
      return { ok: true, data: out }
    }
    case 'pathThreads': {
      // The threads that worked on a note or a page: the strip at the top of either.
      const path = readVaultAsk(a.query.path)
      if (!path) return refuse(400, 'path')
      const rows = await chatsOfNote(path, [], st.pathways)
      return { ok: true, data: rows.slice(0, 12).map((t) => phoneThread(st, t)) }
    }
    case 'pages': {
      const list = await listArtifacts()
      return { ok: true, data: phonePages(list, st.marks ?? [], st.homeArtifact ?? null, st.flags?.artifactsWeb === true) }
    }
    case 'pageStar': {
      // A star from the phone: the same store the Mac's ☆ writes, so the rail,
      // ⌘O and ⌥⌘1–9 have it at once. Answered with the pages as they are now.
      const ask = readPageStar(a.body)
      if (!ask) return refuse(400, 'star')
      const owner = await ownerOf(ask.path)
      if (!owner) return refuse(404, 'page')
      const had = st.marks ?? []
      const marks = starPage(had, owner, ask.on)
      if (marks.length !== had.length || marks.some((m, i) => m !== had[i])) await d.setMarks(marks)
      const list = await listArtifacts()
      return { ok: true, data: phonePages(list, marks, st.homeArtifact ?? null, st.flags?.artifactsWeb === true) }
    }
    case 'page': {
      // One file of a page: the page itself, or what it loads beside it — through main's own guards.
      const asked = readVaultAsk(a.query.path)
      if (!asked) return refuse(400, 'path')
      const rel = isArtifactPath(asked) ? artifactPath(asked) : assetPath(asked)
      const type = rel === null ? null : typeOf(rel)
      if (rel === null || type === null) return refuse(404, 'page')
      try {
        const full = join(VAULT, rel)
        const st2 = await stat(full)
        if (!st2.isFile()) return refuse(404, 'page')
        if (st2.size > PAGE_FILE_MAX) return refuse(413, 'too-big')
        const body = await readFile(full)
        return {
          ok: true,
          bytes: body.toString('base64'),
          type,
          headers: { 'content-security-policy': phonePageCsp(st.flags?.artifactsWeb === true), 'x-content-type-options': 'nosniff' }
        }
      } catch {
        return refuse(404, 'page')
      }
    }
    case 'pageShot': {
      // What the page looked like when the Mac last drew it: the cards in the phone's list.
      const path = readVaultAsk(a.query.path)
      if (!path) return refuse(400, 'path')
      const shot = (await pageShots([path]))[path]
      const m = shot ? /^data:image\/jpeg;base64,(.+)$/.exec(shot.url) : null
      if (!m) return refuse(404, 'shot')
      return { ok: true, bytes: m[1], type: 'image/jpeg', headers: { 'x-shot-at': String(Math.round(shot!.at)) } }
    }
    case 'pageAct': {
      // A tap on a page on the phone asked something done. The phone holds the
      // press rule a window holds (only just after a person's tap); main holds
      // the rest, as for a page on the Mac: the intent, the rate, the log.
      const act = readPageAct(a.body)
      if (!act) return refuse(400, 'act')
      const owner = await ownerOf(act.path)
      if (!owner) return refuse(404, 'page')
      return { ok: true, data: await actOnArtifact(owner, act.intent, [artifactUrl(owner)]) }
    }
    case 'pageActs': {
      const path = readVaultAsk(a.query.path)
      if (!path) return refuse(400, 'path')
      const owner = await ownerOf(path)
      if (!owner) return refuse(404, 'page')
      const got = await artifactActs(owner, a.query.stamp ?? null, [artifactUrl(owner)])
      return got ? { ok: true, data: got } : refuse(404, 'page')
    }
    case 'pageStateGet': {
      const path = readVaultAsk(a.query.path)
      if (!path) return refuse(400, 'path')
      const owner = await ownerOf(path)
      if (!owner) return refuse(404, 'page')
      return { ok: true, data: await getPageState(owner, [artifactUrl(owner)]) }
    }
    case 'pageStateSet': {
      const keep = readPageKeep(a.body)
      if (!keep) return refuse(400, 'state')
      const owner = await ownerOf(keep.path)
      if (!owner) return refuse(404, 'page')
      return { ok: true, data: await setPageState(owner, keep.value, [artifactUrl(owner)]) }
    }
    default:
      return refuse(404, 'op')
  }
}

/** The page whose acts and state these are (`pageOwner`): null unless it is a page of the vault. */
async function ownerOf(path: string): Promise<string | null> {
  if (artifactPath(path) === null) return null
  const pages = new Set((await listArtifacts()).map((p) => p.path))
  const owner = pageOwner(path, (p) => pages.has(p))
  return artifactPath(owner)
}

interface FiledMeeting {
  note: string
  audio: string
  /** Its transcript (or why there is none) is in the note. */
  text: boolean
  at: number
}

/** Which meetings from the phone are filed, and where: kept beside the pieces. */
async function readFiled(): Promise<Record<string, FiledMeeting>> {
  try {
    const got = JSON.parse(await readFile(join(MEETINGS(), 'filed.json'), 'utf8')) as unknown
    return got && typeof got === 'object' && !Array.isArray(got) ? (got as Record<string, FiledMeeting>) : {}
  } catch {
    return {}
  }
}

async function writeFiled(filed: Record<string, FiledMeeting>): Promise<void> {
  await mkdir(MEETINGS(), { recursive: true })
  const tmp = join(MEETINGS(), 'filed.json.tmp')
  await writeFile(tmp, JSON.stringify(filed, null, 1))
  await rename(tmp, join(MEETINGS(), 'filed.json'))
}

/** A new note called `name` in `into`, or `name 2`, `name 3`… when that is taken. */
async function newNamed(d: LinkDeps, base: string, into: string): Promise<{ path?: string; name: string; reason?: string }> {
  let name = base
  let made = await d.createNote(name, into)
  for (let n = 2; !made.ok && n < 10; n++) {
    name = `${base} ${n}`
    made = await d.createNote(name, into)
  }
  return made.ok && made.path ? { path: made.path, name } : { name, reason: made.reason }
}

/** Where a voice note goes when Settings names no folder: the vault's own inbox, however it is spelled, or Inbox. */
export async function inboxOf(): Promise<string> {
  try {
    const top = await readdir(VAULT, { withFileTypes: true })
    const found = top.find((e) => e.isDirectory() && e.name.toLowerCase() === 'inbox')
    if (found) return found.name
  } catch {
    /* no vault to read: Inbox, made by createNote */
  }
  return 'Inbox'
}

/* ---------- main's side ---------- */

/** Called once, at launch: the link starts if Settings has it on. */
export async function startLink(d: LinkDeps): Promise<void> {
  deps = d
  const st = await d.state()
  if (st.phoneLink?.on) await start()
}

/** Settings → iPhone switched. */
export async function switchLink(on: boolean): Promise<LinkStatus> {
  restarts = 0
  if (on) await start()
  else stop()
  return { ...status }
}

export function linkStatus(): LinkStatus {
  return { ...status }
}

/** A new key: the phone that had the old one is cut off, and the QR code changes. */
export async function pairAgain(): Promise<LinkStatus> {
  const t = await newToken()
  if (!t) return { ...status }
  token = t
  write({ t: 'token', token: t })
  setStatus({ phones: 0 })
  return { ...status }
}

/** Forget the key, and stop listening. */
export async function forgetPhone(): Promise<LinkStatus> {
  stop()
  token = null
  await rm(KEY_FILE(), { force: true })
  return { ...status }
}

/** Every thread's event, to the phones listening, as they hear it. */
export function linkEvent(e: StreamEvent): void {
  // Named whether or not a phone is listening now: the name is for the rail too.
  if (e.type === 'done' && toName.delete(e.sessionId)) void deps?.name(e.sessionId)
  if (!child || status.state !== 'listening') return
  const p = phoneEvent(e)
  if (p) write({ t: 'event', event: p })
}

/**
 * A thread started on a recording once it is filed (recordings.ts): as one the
 * phone starts, with the app's model and safety, named once its first turn is
 * done, and offered on the Mac when you come back to it.
 */
export async function startRecordingThread(text: string): Promise<string | null> {
  const d = deps
  if (!d) return null
  const st = await d.state()
  const id = randomUUID()
  toName.add(id)
  d.sessionFor(optionsFor(st, id, true, false)).send(text)
  await d.started(id, text)
  return id
}

/** The thread list moved: phones fetch it again. */
export function linkThreadsMoved(): void {
  if (!child || status.state !== 'listening') return
  write({ t: 'event', event: { type: 'threads' } })
}

export function stopLink(): void {
  stop()
}

/**
 * A driven check standing in for the phone (index.ts, in a driven capture
 * only, which only a development run makes): asked as the phone asks, and
 * answered as the link would answer it — with no network between, since the
 * window's own page may reach none.
 */
export async function askAsPhone(op: string, body: unknown, thread: string | null = null): Promise<Answer> {
  return handle(op, { thread, body, query: {} })
}
