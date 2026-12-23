import { app, safeStorage } from 'electron'
import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  cacheName,
  chunks,
  curlConfig,
  ELEVEN_HOST,
  isKey,
  isVoiceId,
  keyTail,
  modelOf,
  retryAfter,
  sayRequest,
  troubleDetail,
  troubleOf,
  voicesOf,
  type ElevenTrouble,
  type ElevenVoice
} from '../shared/eleven'
import { devEnv } from './dev'
import { loadState } from './state'

/**
 * READ ALOUD IN AN ELEVENLABS VOICE — MAIN'S HALF.
 *
 * Off unless Settings → Interface → Read aloud → Voices says ElevenLabs, and
 * nothing at all without a key. Then each line being read is sent, and only
 * it: the words, the voice and the model (shared/eleven.ts says exactly what).
 *
 * LANES ITSELF STILL MAKES NO NETWORK CALL. Each request is handed to
 * `/usr/bin/curl`, told by a config on its stdin — so the key never shows in
 * the process list — to go to ElevenLabs over https and nowhere else, follow no
 * redirect, and write the audio to a file here; as *Check for updates* hands
 * its fetch to git. checks/no-network.mjs holds that this is the one place
 * curl is started, and that it is pointed at ELEVEN_HOST alone.
 *
 * THE KEY is kept with Electron's safeStorage — on a Mac, encrypted by a key
 * in the Keychain — in a file beside the state file, never in the state file
 * and never handed back to the window: the window learns only that one is
 * kept, and its last four characters.
 *
 * A LINE HEARD ONCE IS NOT PAID FOR TWICE. The audio is kept, by the words,
 * the voice and the model, in `Voice Cache` beside the state file — going back
 * a paragraph, or reading a note again, plays it from there. The oldest go
 * when the cache passes 300 MB.
 *
 * A LINE IS ASKED AGAIN, NOT GIVEN UP. Two lines go to ElevenLabs at a time —
 * the most every plan takes at once; more wait their turn rather than be
 * refused with 429 — and a line that meets a moment's trouble (busy, no
 * answer) is asked again after a short wait (shared/eleven.ts `retryAfter`),
 * so a reader, here or on the phone, is not told it failed for a hiccup.
 */

const KEY_FILE = (): string => join(app.getPath('userData'), 'elevenlabs.key')
const CACHE = (): string => join(app.getPath('userData'), 'Voice Cache')
const CACHE_MAX = 300 * 1024 * 1024
/** A check's stand-in for curl, in development only (checks/read-aloud-eleven.js). */
const CURL = (): string => devEnv('LANES_CURL') ?? '/usr/bin/curl'

/* ---------- the key ---------- */

/**
 * Whether this machine can keep a key encrypted. A driven check runs on Linux
 * with no keyring, where safeStorage keeps nothing; there, in development only,
 * LANES_PLAIN_KEYS lets it use its in-memory password instead. On a Mac the
 * switch does nothing: the Keychain is always there.
 */
function canKeep(): boolean {
  if (process.platform === 'linux' && devEnv('LANES_PLAIN_KEYS')) safeStorage.setUsePlainTextEncryption(true)
  return safeStorage.isEncryptionAvailable()
}

export interface KeyState {
  kept: boolean
  /** Its last four characters, to tell one key from another. */
  tail: string
  /** Whether this Mac can keep a key encrypted at all. */
  safe: boolean
}

async function readKey(): Promise<string | null> {
  try {
    if (!canKeep()) return null
    const raw = await readFile(KEY_FILE())
    const key = safeStorage.decryptString(raw)
    return isKey(key) ? key : null
  } catch {
    return null
  }
}

export async function keyState(): Promise<KeyState> {
  const key = await readKey()
  return { kept: Boolean(key), tail: key ? keyTail(key) : '', safe: canKeep() }
}

/** Keep a key, or with null forget the one kept. Refused when it is no key, or this Mac cannot keep it safely. */
export async function setKey(key: unknown): Promise<KeyState> {
  if (key === null) {
    await rm(KEY_FILE(), { force: true })
    return keyState()
  }
  const k = typeof key === 'string' ? key.trim() : ''
  if (isKey(k) && canKeep()) {
    await writeFile(KEY_FILE(), safeStorage.encryptString(k), { mode: 0o600 })
  }
  return keyState()
}

/* ---------- curl ---------- */

/** One request through curl: the status, and where the answer was written. */
function curl(url: string, key: string, out: string, body?: string): Promise<number> {
  return new Promise((done) => {
    let config: string
    try {
      config = curlConfig({ url, key, out, body })
    } catch {
      done(0)
      return
    }
    // An empty environment but for what curl needs to find its certificates:
    // no proxy variable or curlrc of the shell's sends this anywhere else.
    const child = spawn(CURL(), ['-q', '-K', '-'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { PATH: '/usr/bin:/bin', HOME: app.getPath('userData') }
    })
    let said = ''
    child.stdout.setEncoding('utf8').on('data', (c: string) => (said += c))
    child.on('error', () => done(0))
    child.on('close', () => done(Number(said.trim()) || 0))
    child.stdin.end(config)
  })
}

/**
 * The answer curl wrote, whole, and the file gone. Whole: a voice list is tens
 * of kilobytes, and cut short it is not JSON — the first real account's list
 * was cut at 2,000 characters and read as "did not answer as expected"
 * (Simon, 30 Nov). Capped well above any list, so a runaway answer is not.
 */
const ANSWER_MAX = 16 * 1024 * 1024
async function answerOf(file: string): Promise<string> {
  try {
    const s = await stat(file)
    if (s.size > ANSWER_MAX) return ''
    return await readFile(file, 'utf8')
  } catch {
    return ''
  } finally {
    await unlink(file).catch(() => undefined)
  }
}

/** Why a request failed: the one word, and what ElevenLabs said in its own. */
export type Refused = { trouble: ElevenTrouble; detail?: string }

/** Whether a line may be sent at all: the switch on — main's own state, not the window's word — and a key kept. */
async function allowedKey(): Promise<{ key: string } | Refused> {
  if ((await loadState()).speechEngine !== 'elevenlabs') return { trouble: 'off' }
  const key = await readKey()
  return key ? { key } : { trouble: 'key' }
}

/* ---------- the voices ---------- */

export async function listVoices(): Promise<{ voices: ElevenVoice[] } | Refused> {
  // Asked of ElevenLabs only with the switch on, as a line is.
  const ok = await allowedKey()
  if ('trouble' in ok) return ok
  const key = ok.key
  await mkdir(CACHE(), { recursive: true })
  const voices: ElevenVoice[] = []
  let token: string | null = null
  // Five pages of a hundred: more voices than anybody picks from.
  for (let page = 0; page < 5; page++) {
    const out = join(CACHE(), `voices-${randomBytes(6).toString('hex')}.json`)
    const q = new URLSearchParams({ page_size: '100', include_total_count: 'false' })
    if (token) q.set('next_page_token', token)
    const status = await curl(`https://${ELEVEN_HOST}/v2/voices?${q}`, key, out)
    const text = await answerOf(out)
    const trouble = troubleOf(status, text)
    if (trouble) return page ? { voices } : { trouble, detail: troubleDetail(status, text) }
    let json: unknown
    try {
      json = JSON.parse(text)
    } catch {
      return page ? { voices } : { trouble: 'failed', detail: `HTTP ${status} · the voice list did not read as JSON (${text.length} characters)` }
    }
    const got = voicesOf(json)
    voices.push(...got.voices)
    token = got.next
    if (!token) break
  }
  return { voices }
}

/* ---------- a line ---------- */

const hash = (s: string): string => createHash('sha256').update(s).digest('hex').slice(0, 40)
let writes = 0

/**
 * Lines asked of ElevenLabs at once, at most. Every plan takes two (Free's
 * limit; Starter takes three), and a reader asks for the line it reads and the
 * next two — the phone and this Mac maybe both. More wait here for their turn.
 */
const AT_ONCE = 2
let asking = 0
const turns: (() => void)[] = []

async function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  // A turn let go is handed straight to the next in line, so none slips in between.
  if (asking >= AT_ONCE) await new Promise<void>((go) => turns.push(go))
  else asking++
  try {
    return await ask()
  } finally {
    const next = turns.shift()
    if (next) next()
    else asking--
  }
}

/** The audio for one line — from the cache, or from ElevenLabs — as MP3 bytes. */
export async function say(req: unknown): Promise<{ audio: Uint8Array } | Refused> {
  const r = (req ?? {}) as Record<string, unknown>
  if (typeof r.text !== 'string' || !r.text.trim() || r.text.length > 20000 || !isVoiceId(r.voiceId)) {
    return { trouble: 'failed', detail: 'the line asked for was not one Lanes sends' }
  }
  const ok = await allowedKey()
  if ('trouble' in ok) return ok
  const key = ok.key
  const lang = r.lang === 'de' ? 'de' : 'en'
  const model = modelOf(r.model)
  const text = r.text.trim()
  await mkdir(CACHE(), { recursive: true })
  const file = join(CACHE(), cacheName({ text, voiceId: r.voiceId, model }, hash))
  try {
    const audio = await readFile(file)
    // Touched, so the cache lets the oldest heard go first.
    const now = new Date()
    void utimes(file, now, now).catch(() => undefined)
    return { audio: new Uint8Array(audio) }
  } catch {
    // Not heard before: asked for.
  }
  const parts = chunks(text)
  const audio: Buffer[] = []
  for (let i = 0; i < parts.length; i++) {
    const { url, body } = sayRequest({
      text: parts[i],
      lang,
      voiceId: r.voiceId,
      model,
      before: i ? parts[i - 1] : typeof r.before === 'string' ? r.before : undefined,
      after: i < parts.length - 1 ? parts[i + 1] : typeof r.after === 'string' ? r.after : undefined
    })
    const began = Date.now()
    for (let tries = 1; ; tries++) {
      const out = `${file}.part-${randomBytes(6).toString('hex')}`
      const status = await inTurn(() => curl(url, key, out, body))
      if (status >= 200 && status < 300) {
        try {
          audio.push(await readFile(out))
        } finally {
          await unlink(out).catch(() => undefined)
        }
        break
      }
      const said = await answerOf(out)
      const trouble = troubleOf(status, said) ?? 'failed'
      const wait = retryAfter(trouble, tries, Date.now() - began)
      if (wait === null) return { trouble, detail: troubleDetail(status, said) }
      await new Promise((go) => setTimeout(go, wait))
    }
  }
  const all = Buffer.concat(audio)
  if (!all.length) return { trouble: 'failed', detail: 'ElevenLabs answered with no audio' }
  const tmp = `${file}.new-${randomBytes(6).toString('hex')}`
  await writeFile(tmp, all)
  await rename(tmp, file)
  if (++writes % 40 === 1) void trimCache()
  return { audio: new Uint8Array(all) }
}

/** The oldest heard lines go once the cache passes CACHE_MAX. */
async function trimCache(): Promise<void> {
  try {
    const names = (await readdir(CACHE())).filter((n) => n.endsWith('.mp3'))
    const files = await Promise.all(
      names.map(async (n) => {
        const s = await stat(join(CACHE(), n))
        return { n, size: s.size, at: s.mtimeMs }
      })
    )
    let total = files.reduce((a, f) => a + f.size, 0)
    for (const f of files.sort((a, b) => a.at - b.at)) {
      if (total <= CACHE_MAX) break
      await unlink(join(CACHE(), f.n)).catch(() => undefined)
      total -= f.size
    }
  } catch {
    // A cache that cannot be read is trimmed next time.
  }
}

/** Settings → *Forget heard lines*: the cache, gone. */
export async function clearVoiceCache(): Promise<void> {
  await rm(CACHE(), { recursive: true, force: true })
}
