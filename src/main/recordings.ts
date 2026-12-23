import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { mkdir, open, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  RECORDING_KEEP_DAYS,
  autoPrompt,
  cleanSegments,
  isRecordingFile,
  meetingFile,
  meetingsFolder,
  paragraphs,
  plainText,
  providerName,
  readWhisper,
  recordingExt,
  recordingFileName,
  recordingTitle,
  threadPrompt,
  timedText,
  voiceFile,
  type RecordingAsk,
  type RecordingState,
  type RecordingStatus,
  type RecordingsEngine as Engine,
  type RecordingsOverview,
  type Written
} from '../shared/recordings.ts'

export type { RecordingsOverview }

/**
 * RECORDINGS FROM THE PHONE, WRITTEN UP ON THE MAC: MAIN'S HALF.
 *
 * A long voice note or a meeting recorded on the iPhone arrives in pieces
 * (link.ts `meetingPart`), and the phone then says it is whole (`recording`).
 * From there it is this file's, one recording at a time, in order:
 *
 *   1. PUT TOGETHER and checked against the phone's fingerprint, then kept in
 *      Lanes' own folder (userData/phone-recordings/<id>/): never the vault,
 *      never Dropbox. Only now may the phone stop sending it.
 *   2. WRITTEN UP by whisper.cpp on this Mac (`whisper-cli`, a model in
 *      userData/whisper/): the sound made into 16 kHz WAV by macOS's own
 *      afconvert, heard at a low priority, its words kept beside it.
 *   3. FILED in the vault as a file of its own — a meeting where the vault
 *      keeps transcripts, a voice note where the phone's notes go — never over
 *      another. Now the phone may let its copy go.
 *   4. A THREAD started on it, told to file it the way the vault files such
 *      things (Settings → iPhone), once.
 *   5. THE SOUND let go thirty days after it was filed. Never before: a
 *      recording that could not be written up or filed stays, and says why.
 *
 * Every step is written down before the next begins (job.json), so a Mac that
 * sleeps, or a Lanes that quits, mid-way picks up where it was at the next
 * launch. Nothing here reaches the network: it starts two programs and reads
 * what they write (checks/no-network.mjs).
 */

export interface RecordingSettings {
  notesInto: string
  meetingsInto: string
  /** Start a thread on each recording once it is filed. */
  threads: boolean
  afterMeeting: string
  afterVoice: string
}

export interface RecordingDeps {
  /** userData/phone-recordings. */
  dir: string
  /** Where link.ts keeps the pieces as they come (userData/phone-meetings). */
  pieces: string
  /** userData/whisper: the speech model, and the voice-activity model. */
  whisperDir: string
  settings(): Promise<RecordingSettings>
  /** Where a voice note goes when Settings names no folder. */
  inbox(): Promise<string>
  /** Whether the vault has this folder. */
  hasFolder(rel: string): Promise<boolean>
  /** A vault file's text; null when there is none. */
  readVault(rel: string): Promise<string | null>
  /** A new file in the vault, read-only folder or not, never over another: 'exists' when the name is taken. */
  addFile(folder: string, name: string, body: string): Promise<{ ok: boolean; path?: string; reason?: string }>
  /** The vault's skills, by their folder names. */
  skills(): Promise<string[]>
  /** A thread started with these words: its id, or null when none could be. */
  startThread(text: string): Promise<string | null>
  /** Something about a recording moved: Settings and the phone may look again. */
  changed(): void
  /** For checks: programs and models in place of the Mac's own. */
  overrides?: { cli?: string; model?: string; vad?: string; convert?: string; nice?: string | null }
  now?(): number
}

interface Job extends RecordingAsk {
  /** The sound, in the job's folder. */
  audio: string
  received: number
  state: RecordingState
  progress: number | null
  /** The vault path of its words. */
  file: string | null
  thread: string | null
  /** A thread was asked for (once: a second would do the filing twice). */
  threadTried: boolean
  trouble: string | null
  tries: number
  /** Not tried again before this. */
  next: number
  filedAt: number | null
  clearedAt: number | null
}

const KEEP_MS = RECORDING_KEEP_DAYS * 24 * 3600 * 1000
/** A record of a recording long let go: kept this long, so a phone asking late is still answered. */
const FORGET_MS = 180 * 24 * 3600 * 1000
const SWEEP_MS = 6 * 3600 * 1000
/** Minutes before a recording that failed is tried again: soon at first, then every six hours. */
const BACKOFF_MIN = [1, 5, 15, 60, 180, 360]

let deps: RecordingDeps | null = null
const jobs = new Map<string, Job>()
let loaded: Promise<void> | null = null
let running = false
let again = false
let timer: NodeJS.Timeout | null = null
let sweeper: NodeJS.Timeout | null = null

const now = (): number => deps?.now?.() ?? Date.now()
const folderOf = (id: string): string => join((deps as RecordingDeps).dir, id)

/* ---------- kept on disk ---------- */

async function save(job: Job): Promise<void> {
  const file = join(folderOf(job.id), 'job.json')
  await writeFile(`${file}.tmp`, JSON.stringify(job, null, 1))
  await rename(`${file}.tmp`, file)
}

async function load(): Promise<void> {
  const d = deps as RecordingDeps
  await mkdir(d.dir, { recursive: true })
  for (const e of await readdir(d.dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue
    try {
      const job = JSON.parse(await readFile(join(d.dir, e.name, 'job.json'), 'utf8')) as Job
      if (job && job.id === e.name) {
        // Lanes stopped while it was being written up: it is written up again.
        if (job.state === 'writing') {
          job.state = 'received'
          job.progress = null
        }
        job.next = 0
        jobs.set(job.id, job)
      }
    } catch {
      /* not a recording's folder */
    }
  }
  // Left half-made by a stop mid-way: the pieces are still there, and the phone sends the ask again.
  for (const e of await readdir(d.dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name.endsWith('.tmp')) await rm(join(d.dir, e.name), { recursive: true, force: true })
  }
}

function status(job: Job): RecordingStatus {
  return {
    id: job.id,
    kind: job.kind,
    title: recordingTitle(job),
    at: job.at,
    seconds: job.seconds,
    state: job.state,
    progress: job.progress,
    file: job.file,
    thread: job.thread,
    trouble: job.trouble
  }
}

/* ---------- the speech model ---------- */

const MODELS = ['ggml-large-v3-turbo.bin', 'ggml-large-v3-turbo-q8_0.bin', 'ggml-large-v3-turbo-q5_0.bin', 'ggml-large-v3.bin']

function firstFile(paths: string[]): string | null {
  for (const p of paths) {
    try {
      if (statSync(p).isFile()) return p
    } catch {
      /* not there */
    }
  }
  return null
}

/** What writes recordings up here: whisper.cpp's program, a model for it, and macOS's converter. */
export function engine(): Engine {
  const d = deps
  const o = d?.overrides ?? {}
  const dirs = [...new Set([...(process.env.PATH ?? '').split(':').filter(Boolean), '/opt/homebrew/bin', '/usr/local/bin'])]
  // An override of '' is none at all: a check standing in for a Mac without it.
  const cli = o.cli !== undefined ? o.cli || null : firstFile(dirs.map((x) => join(x, 'whisper-cli')))
  let model = o.model !== undefined ? o.model || null : null
  let vad = o.vad !== undefined ? o.vad || null : null
  if (d && ((!model && o.model === undefined) || (!vad && o.vad === undefined))) {
    let names: string[] = []
    try {
      names = readdirSync(d.whisperDir)
    } catch {
      /* no folder yet */
    }
    if (!model && o.model === undefined) {
      model = firstFile(MODELS.map((m) => join(d.whisperDir, m)))
      // Another model put there by hand: the biggest, which hears best.
      if (!model) {
        const other = names
          .filter((n) => /^ggml-.+\.bin$/i.test(n) && !/silero|vad/i.test(n))
          .map((n) => join(d.whisperDir, n))
          .sort((a, b) => statSync(b).size - statSync(a).size)
        model = other[0] ?? null
      }
    }
    if (!vad && o.vad === undefined) {
      const v = names.filter((n) => /^ggml-silero.*\.bin$/i.test(n)).sort().reverse()
      vad = v.length ? join(d.whisperDir, v[0]) : null
    }
  }
  const convert = o.convert !== undefined ? o.convert || null : firstFile(['/usr/bin/afconvert'])
  const why = !cli
    ? 'whisper.cpp is not installed on this Mac'
    : !model
      ? `there is no speech model in ${d?.whisperDir ?? 'the whisper folder'}`
      : !convert
        ? 'afconvert is missing on this Mac'
        : null
  return { cli, model, vad, convert, ready: !why, why, provider: model ? providerName(model) : null }
}

/** A program run to its end: what it said, or why it stopped. */
function run(
  bin: string,
  args: string[],
  limits: { total: number; quiet: number },
  heard?: (line: string) => void
): Promise<{ code: number | null; last: string }> {
  return new Promise((resolve) => {
    const c = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let last = ''
    let quiet: NodeJS.Timeout | null = null
    const hush = (): void => {
      if (quiet) clearTimeout(quiet)
      quiet = setTimeout(() => {
        last = `nothing heard from it for ${Math.round(limits.quiet / 60000)} minutes`
        c.kill('SIGKILL')
      }, limits.quiet)
    }
    const total = setTimeout(() => {
      last = 'it took too long'
      c.kill('SIGKILL')
    }, limits.total)
    hush()
    const read = (chunk: Buffer): void => {
      hush()
      for (const line of chunk.toString('utf8').split(/\r?\n|\r/)) {
        const l = line.trim()
        if (!l) continue
        if (!/^(whisper_|ggml_|main:|system_info|operator)/.test(l)) last = l.slice(0, 300)
        heard?.(l)
      }
    }
    c.stdout.on('data', read)
    c.stderr.on('data', read)
    c.on('error', (err) => {
      last = String(err).slice(0, 300)
    })
    c.on('close', (code) => {
      clearTimeout(total)
      if (quiet) clearTimeout(quiet)
      resolve({ code, last })
    })
  })
}

/** The recording written up: its words, in paragraphs, with times for a meeting. */
async function writeUp(job: Job, eng: Engine): Promise<Written> {
  const d = deps as RecordingDeps
  const dir = folderOf(job.id)
  const wav = join(dir, 'work.wav')
  const out = join(dir, 'whisper')
  await rm(wav, { force: true })
  await rm(`${out}.json`, { force: true })
  const conv = await run(eng.convert as string, ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', join(dir, job.audio), wav], {
    total: 20 * 60_000,
    quiet: 20 * 60_000
  })
  if (conv.code !== 0 || !existsSync(wav)) throw new Error(`The recording could not be read (${conv.last || `afconvert ${conv.code}`})`)
  const args = ['-m', eng.model as string, '-f', wav, '-l', job.language ?? 'auto', '-oj', '-of', out, '-pp', '-t', '4']
  // Silence cut out first, when the model for it is there; else the model is told to write no sounds.
  if (eng.vad) args.push('--vad', '-vm', eng.vad)
  else args.push('-sns')
  const nice = d.overrides?.nice === null ? null : (d.overrides?.nice ?? firstFile(['/usr/bin/nice']))
  let shown = -1
  const heard = (line: string): void => {
    const m = /progress\s*=\s*(\d{1,3})\s*%/.exec(line)
    if (!m) return
    const p = Math.min(100, Number(m[1]))
    job.progress = p
    // Told every five per cent: Settings and the phone show it.
    if (p >= shown + 5) {
      shown = p
      d.changed()
    }
  }
  const limits = { total: Math.max(60 * 60_000, job.seconds * 2000), quiet: 20 * 60_000 }
  const res = nice
    ? await run(nice, ['-n', '10', eng.cli as string, ...args], limits, heard)
    : await run(eng.cli as string, args, limits, heard)
  await rm(wav, { force: true })
  if (res.code !== 0) throw new Error(`whisper.cpp stopped${res.last ? `: ${res.last}` : ` (${res.code})`}`)
  let parsed: ReturnType<typeof readWhisper> = null
  try {
    parsed = readWhisper(JSON.parse(await readFile(`${out}.json`, 'utf8')))
  } catch {
    parsed = null
  }
  if (!parsed) throw new Error('whisper.cpp wrote nothing that could be read')
  const paras = paragraphs(cleanSegments(parsed.segments))
  return {
    text: job.kind === 'meeting' ? timedText(paras, job.marks) : plainText(paras),
    language: parsed.language,
    provider: eng.provider ?? 'Whisper'
  }
}

/* ---------- one recording, one step at a time ---------- */

function failed(job: Job, why: string): void {
  job.tries += 1
  job.trouble = why
  job.progress = null
  job.next = now() + BACKOFF_MIN[Math.min(job.tries - 1, BACKOFF_MIN.length - 1)] * 60_000
}

/** Where its words go. */
async function folderFor(job: Job, s: RecordingSettings): Promise<string> {
  const d = deps as RecordingDeps
  const notes = s.notesInto.trim() || (await d.inbox())
  if (job.kind === 'voice') return notes
  const parent = notes.includes('/') ? notes.slice(0, notes.lastIndexOf('/')) : ''
  const have = new Set<string>()
  for (const name of ['transcripts', 'Transcripts']) {
    const f = [parent, name].filter(Boolean).join('/')
    if (await d.hasFolder(f)) have.add(f)
  }
  return meetingsFolder(notes, s.meetingsInto, (f) => have.has(f))
}

async function file(job: Job, words: Written): Promise<void> {
  const d = deps as RecordingDeps
  const s = await d.settings()
  const folder = await folderFor(job, s)
  const body = job.kind === 'meeting' ? meetingFile(job, words) : voiceFile(job, words)
  for (let n = 1; n < 10; n++) {
    const name = recordingFileName(job, n)
    const made = await d.addFile(folder, name, body)
    if (made.ok && made.path) {
      job.file = made.path
      break
    }
    if (made.reason !== 'exists') {
      failed(job, `It could not be filed in ${folder}: ${made.reason ?? 'no reason given'}`)
      return
    }
    // Written already, just before Lanes stopped: this recording's own file, not another's.
    const there = await d.readVault([folder, name].filter(Boolean).join('/'))
    if (there !== null && isRecordingFile(there, job.id)) {
      job.file = [folder, name].filter(Boolean).join('/')
      break
    }
  }
  if (!job.file) {
    failed(job, `Every name for it in ${folder} is taken`)
    return
  }
  job.state = 'filed'
  job.filedAt = now()
  job.progress = null
  job.trouble = null
  job.tries = 0
}

async function startOn(job: Job): Promise<void> {
  const d = deps as RecordingDeps
  const s = await d.settings()
  job.threadTried = true
  await save(job)
  if (!s.threads || !job.file) return
  const own = (job.kind === 'meeting' ? s.afterMeeting : s.afterVoice).trim()
  const template = own || autoPrompt(job.kind, await d.skills())
  const text = threadPrompt(template, job.file)
  if (!text) return
  try {
    job.thread = await d.startThread(text)
  } catch {
    job.thread = null
  }
  if (!job.thread) job.trouble = 'Filed, but no thread could be started on it'
}

async function advance(job: Job): Promise<void> {
  const d = deps as RecordingDeps
  const wordsFile = join(folderOf(job.id), 'words.json')
  if (!job.file) {
    let words: Written | null = null
    try {
      words = JSON.parse(await readFile(wordsFile, 'utf8')) as Written
    } catch {
      words = null
    }
    if (!words) {
      const eng = engine()
      if (!eng.ready) {
        // Waits, with its reason, until whisper.cpp is set up and Settings looks again (or Lanes starts).
        job.trouble = `It waits here: ${eng.why}.`
        job.next = Number.MAX_SAFE_INTEGER
        await save(job)
        d.changed()
        return
      }
      job.state = 'writing'
      job.progress = 0
      job.trouble = null
      await save(job)
      d.changed()
      try {
        words = await writeUp(job, eng)
        await writeFile(`${wordsFile}.tmp`, JSON.stringify(words))
        await rename(`${wordsFile}.tmp`, wordsFile)
      } catch (err) {
        job.state = 'received'
        failed(job, err instanceof Error ? err.message : String(err))
        await save(job)
        d.changed()
        return
      }
    }
    await file(job, words)
    await save(job)
    d.changed()
    if (!job.file) return
  }
  if (!job.threadTried) {
    await startOn(job)
    await save(job)
    d.changed()
  }
}

/** The sound of recordings filed thirty days ago, let go; records of ones long gone, forgotten. */
async function sweep(): Promise<void> {
  const t = now()
  for (const job of [...jobs.values()]) {
    if (job.state === 'filed' && job.filedAt !== null && t - job.filedAt >= KEEP_MS) {
      const dir = folderOf(job.id)
      await rm(join(dir, job.audio), { force: true })
      await rm(join(dir, 'work.wav'), { force: true })
      job.state = 'cleared'
      job.clearedAt = t
      await save(job)
      deps?.changed()
    } else if (job.state === 'cleared' && job.clearedAt !== null && t - job.clearedAt >= FORGET_MS) {
      await rm(folderOf(job.id), { recursive: true, force: true })
      jobs.delete(job.id)
    }
  }
}

function needsWork(job: Job): boolean {
  return !job.file || !job.threadTried
}

/** Works through what is waiting, oldest first, one at a time; once more if something came meanwhile. */
export function kick(): void {
  if (!deps) return
  if (running) {
    again = true
    return
  }
  running = true
  void (async () => {
    try {
      await loaded
      do {
        again = false
        for (;;) {
          const t = now()
          const job = [...jobs.values()].filter((j) => needsWork(j) && j.next <= t).sort((a, b) => a.received - b.received)[0]
          if (!job) break
          await advance(job)
        }
        await sweep()
      } while (again)
    } finally {
      running = false
      // The next recording that failed comes round again at its time.
      if (timer) clearTimeout(timer)
      timer = null
      const soon = Math.min(...[...jobs.values()].filter(needsWork).map((j) => j.next))
      if (Number.isFinite(soon) && soon < Number.MAX_SAFE_INTEGER) {
        timer = setTimeout(kick, Math.max(1000, soon - now()))
        timer.unref?.()
      }
    }
  })()
}

/* ---------- what link.ts and Settings ask ---------- */

/** Called once, at launch. */
export function startRecordings(d: RecordingDeps): Promise<void> {
  deps = d
  jobs.clear()
  loaded = load().catch(() => undefined)
  kick()
  if (sweeper) clearInterval(sweeper)
  sweeper = setInterval(kick, SWEEP_MS)
  sweeper.unref?.()
  return loaded
}

export type Received = { ok: true; status: RecordingStatus } | { ok: false; why: 'parts' | 'sha' | 'file' | 'off' }

/**
 * The phone has sent every piece: put together, checked, kept, and queued.
 * Said again (an answer lost on the way), it is answered with where it stands.
 */
export async function receiveRecording(ask: RecordingAsk): Promise<Received> {
  const d = deps
  if (!d) return { ok: false, why: 'off' }
  await loaded
  const had = jobs.get(ask.id)
  if (had) return { ok: true, status: status(had) }
  const ext = recordingExt(ask.type)
  if (!ext) return { ok: false, why: 'file' }
  const pieces = join(d.pieces, ask.id)
  for (let i = 0; i < ask.count; i++) {
    if (!existsSync(join(pieces, `${i}.part`))) return { ok: false, why: 'parts' }
  }
  const tmp = join(d.dir, `.${ask.id}.tmp`)
  await rm(tmp, { recursive: true, force: true })
  await mkdir(tmp, { recursive: true })
  const audio = `audio.${ext}`
  // Piece by piece into one file, the fingerprint taken on the way: a long recording is never all in memory.
  const hash = createHash('sha256')
  const fh = await open(join(tmp, audio), 'w')
  try {
    for (let i = 0; i < ask.count; i++) {
      const bytes = await readFile(join(pieces, `${i}.part`))
      hash.update(bytes)
      await fh.write(bytes)
    }
    await fh.sync()
  } finally {
    await fh.close()
  }
  if (hash.digest('hex') !== ask.sha) {
    await rm(tmp, { recursive: true, force: true })
    await rm(pieces, { recursive: true, force: true })
    return { ok: false, why: 'sha' }
  }
  const job: Job = {
    ...ask,
    audio,
    received: now(),
    state: 'received',
    progress: null,
    file: null,
    thread: null,
    threadTried: false,
    trouble: null,
    tries: 0,
    next: 0,
    filedAt: null,
    clearedAt: null
  }
  await writeFile(join(tmp, 'job.json'), JSON.stringify(job, null, 1))
  await rm(folderOf(ask.id), { recursive: true, force: true })
  await rename(tmp, folderOf(ask.id))
  await rm(pieces, { recursive: true, force: true })
  jobs.set(job.id, job)
  d.changed()
  kick()
  return { ok: true, status: status(job) }
}

export async function recordingStatus(id: string): Promise<RecordingStatus | null> {
  await loaded
  const job = jobs.get(id)
  return job ? status(job) : null
}

export async function recordingsOverview(): Promise<RecordingsOverview | null> {
  const d = deps
  if (!d) return null
  await loaded
  const s = await d.settings()
  const notes = s.notesInto.trim() || (await d.inbox())
  const probe = { kind: 'meeting' } as Job
  const skills = await d.skills()
  return {
    engine: engine(),
    list: [...jobs.values()].sort((a, b) => b.at - a.at).slice(0, 6).map(status),
    meetingsInto: await folderFor(probe, s),
    notesInto: notes,
    auto: { meeting: autoPrompt('meeting', skills), voice: autoPrompt('voice', skills) },
    whisperDir: d.whisperDir
  }
}

/** Settings → Check again: whisper.cpp looked for afresh, and whatever waited on it tried now. */
export async function recheckRecordings(): Promise<RecordingsOverview | null> {
  await loaded
  for (const job of jobs.values()) if (needsWork(job) && job.next === Number.MAX_SAFE_INTEGER) job.next = 0
  kick()
  return recordingsOverview()
}

/** For checks: the queue idle, every timer let go. */
export async function settleRecordings(): Promise<void> {
  await loaded
  for (let i = 0; i < 2000 && (running || again); i++) await new Promise((r) => setTimeout(r, 25))
}

export function stopRecordings(): void {
  if (timer) clearTimeout(timer)
  if (sweeper) clearInterval(sweeper)
  timer = null
  sweeper = null
  deps = null
}
