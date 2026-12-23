import { useSyncExternalStore } from 'react'
import { pickVoice, speedOf, type Segment, type SpeechLang, type VoiceLike } from '@shared/speech'
import { voiceFor } from '@shared/eleven'

/**
 * THE READER: ONE VOICE FOR THE WHOLE WINDOW.
 *
 * A note or a thread handed over as segments (shared/speech.ts) is read one
 * segment at a time through the window's speech synthesis — on a Mac, the
 * Mac's own voices, the ones System Settings → Accessibility → Spoken Content
 * lists, all of which speak on the computer. A voice that says it speaks
 * through a server is never used.
 *
 * One reading at a time, for the whole window, and not owned by a pane: it
 * goes on while you switch tabs or open something else, the way a podcast
 * does, and the status bar is where it is paused and stopped. Starting
 * another reading ends this one.
 *
 * PAUSE IS A STOP THAT REMEMBERS. The synthesizer's own pause holds an
 * utterance open, and how well it comes back from one differs by engine; here
 * a pause cancels, keeping the place — the last word boundary heard, or the
 * segment's start — and resume speaks again from there. A change of speed
 * does the same, so the new pace starts at the word you were on.
 *
 * OR AN ELEVENLABS VOICE, when Settings says so and a key is kept: each
 * segment's audio is asked of main (src/main/voice.ts, which hands it to curl)
 * and played here, the next two asked for while this one plays, so a reading
 * runs on without a gap. Pause is the audio's own, and a new speed is its
 * playback rate. A line ElevenLabs will not say — no key, no credits left, no
 * network — is not said by another voice: main asks again through a moment's
 * trouble (src/main/voice.ts), and when it still fails the reading pauses on
 * that line, the bar says why, and play asks for it again. Simon, 10 Dec:
 * "make sure it's always the 11 Labs" — the voice never changes mid-reading.
 *
 * Module state with a hook over it, rather than React state in App: the
 * pane bodies start a reading, the status bar drives it and App's key and
 * menu reach it, and none of them should re-render the others to do so.
 */

/** What is being read: a note by its path, or a thread by the id of the path of it shown. */
export type ReadTarget = { kind: 'note'; path: string } | { kind: 'chat'; id: string }

export interface ReadJob {
  target: ReadTarget
  /** The note's title or the thread's, as the status bar names it. */
  title: string
  segments: Segment[]
  /**
   * Asked when the last segment has been read: what has been written since —
   * a reply still coming — given how many segments have been read, and
   * whether more may yet come. A thread's reading follows a turn to its end.
   */
  more?: (have: number) => { segments: Segment[]; waiting: boolean }
}

export type ReaderStatus = 'idle' | 'playing' | 'paused'

export interface ReaderState {
  status: ReaderStatus
  /** The reading, with `n` counting readings so a new one is told from the last. */
  job: (ReadJob & { n: number }) | null
  /** The segment being read, or paused on. */
  at: number
  /** The synthesizer's rate: one of SPEEDS. */
  rate: number
  /** At the end of what is there, waiting for a reply still being written. */
  waiting: boolean
  /** Why nothing can be said: no speech in this window, or no voice at all. */
  trouble: string | null
  /** Waiting for a line's audio from ElevenLabs. */
  loading: boolean
  /** Why this reading paused: ElevenLabs could not say the line, in a word. */
  notice: string | null
  /** And ElevenLabs' own words for it — the status and its message — when it gave any. */
  noticeDetail: string | null
}

interface Prefs {
  /** A voice picked in Settings, per language, by its voiceURI. */
  voices: Partial<Record<SpeechLang, string>>
  /** The Mac's preferred languages, which say which region's voice to favour. */
  prefer: readonly string[]
  /** Who reads: the Mac, or ElevenLabs. */
  engine: 'mac' | 'elevenlabs'
  /** ElevenLabs' voice per language, by id, and the model. */
  eleven: { voices: Partial<Record<SpeechLang, string>>; model: string }
}

let state: ReaderState = { status: 'idle', job: null, at: 0, rate: 1, waiting: false, trouble: null, loading: false, notice: null, noticeDetail: null }
let prefs: Prefs = { voices: {}, prefer: [], engine: 'mac', eleven: { voices: {}, model: 'eleven_multilingual_v2' } }
const listeners = new Set<() => void>()
let jobs = 0

function set(next: Partial<ReaderState>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

export function readerState(): ReaderState {
  return state
}

export function subscribeReader(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** The reader, for a component: re-renders when anything about it changes. */
export function useReader(): ReaderState {
  return useSyncExternalStore(subscribeReader, readerState, readerState)
}

/** Whether a reading is of this note or this thread. */
export function sameTarget(a: ReadTarget | null | undefined, b: ReadTarget | null | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false
  return a.kind === 'note' ? a.path === (b as { path: string }).path : a.id === (b as { id: string }).id
}

/* ---------- the synthesizer ---------- */

/**
 * Asked for each time rather than kept: what the window has now. A driven
 * check puts a stand-in in its place (checks/read-aloud.js), as it does for
 * the clipboard.
 */
function synth(): SpeechSynthesis | null {
  const s = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis
  return s && typeof globalThis.SpeechSynthesisUtterance === 'function' ? s : null
}

/** The voices on this computer — never one that speaks through a server. */
export function localVoices(): VoiceLike[] {
  const s = synth()
  if (!s) return []
  try {
    return s.getVoices().filter((v) => v.localService !== false)
  } catch {
    return []
  }
}

/** The voices, once the synthesizer has them: it hands them over late, after a `voiceschanged`. */
export function voicesReady(wait = 1500): Promise<VoiceLike[]> {
  const now = localVoices()
  const s = synth()
  if (now.length || !s) return Promise.resolve(now)
  return new Promise((resolve) => {
    let done = false
    const finish = (): void => {
      if (done) return
      done = true
      s.removeEventListener?.('voiceschanged', finish)
      resolve(localVoices())
    }
    s.addEventListener?.('voiceschanged', finish)
    setTimeout(finish, wait)
  })
}

/** Settings → Read aloud: the voices picked, the speed, the Mac's languages, and who reads. */
export function configureReader(next: {
  voices?: Partial<Record<SpeechLang, string>>
  rate?: unknown
  prefer?: readonly string[]
  engine?: 'mac' | 'elevenlabs'
  eleven?: { voices: Partial<Record<SpeechLang, string>>; model: string }
}): void {
  prefs = {
    voices: next.voices ?? prefs.voices,
    prefer: next.prefer ?? prefs.prefer,
    engine: next.engine ?? prefs.engine,
    eleven: next.eleven ?? prefs.eleven
  }
  if (next.rate !== undefined) {
    const rate = speedOf(next.rate)
    if (rate !== state.rate) setRate(rate)
  }
}

/* ---------- speaking ---------- */

/** The utterance in the air. Held, so it is not collected before its `end` fires. */
let current: SpeechSynthesisUtterance | null = null
/** Which utterance's events still count: anything older was cancelled. */
let token = 0
/** How far into the current segment has been heard, by the last word boundary. */
let heard = 0
/** Where the current utterance started inside its segment. */
let from = 0
let startedAt = 0
let ended = false
let failures = 0
let waitTimer: ReturnType<typeof setTimeout> | null = null

function clearWait(): void {
  if (waitTimer) clearTimeout(waitTimer)
  waitTimer = null
}

/** Back to the start of the word a boundary landed in, so a resume does not begin mid-word. */
function wordStart(text: string, at: number): number {
  let i = Math.max(0, Math.min(at, text.length))
  while (i > 0 && /\S/.test(text[i - 1])) i--
  return i
}

function speak(index: number, offset = 0): void {
  // ElevenLabs is the voice: its line, or a pause that says why — never the Mac's voice instead.
  if (prefs.engine === 'elevenlabs') return cloudVoice(index) ? speakCloud(index) : cloudFailed(index, 'voice', token)
  const s = synth()
  const job = state.job
  if (!job) return
  clearWait()
  stopAudio()
  const seg = job.segments[index]
  if (!s || !seg) return
  const mine = ++token
  try {
    s.cancel()
  } catch {
    // Nothing in the air to cancel.
  }
  from = offset
  heard = offset
  ended = false
  const text = seg.text.slice(offset)
  const u = new SpeechSynthesisUtterance(text)
  const voice = pickVoice(localVoices(), seg.lang, prefs.voices[seg.lang], prefs.prefer)
  if (voice) u.voice = voice as SpeechSynthesisVoice
  u.lang = voice?.lang ?? (seg.lang === 'de' ? 'de-DE' : 'en-US')
  u.rate = state.rate
  u.onstart = () => {
    if (mine !== token) return
    startedAt = Date.now()
  }
  u.onboundary = (e) => {
    if (mine !== token) return
    if (typeof e.charIndex === 'number') heard = from + e.charIndex
  }
  u.onend = () => {
    if (mine !== token || ended) return
    ended = true
    failures = 0
    next()
  }
  u.onerror = (e) => {
    if (mine !== token || ended) return
    // Ours: a cancel for a pause, a skip, a stop.
    if (e.error === 'interrupted' || e.error === 'canceled') return
    ended = true
    failures++
    if (failures >= 3 || e.error === 'synthesis-unavailable' || e.error === 'language-unavailable' || e.error === 'voice-unavailable') {
      stopReading()
      set({ trouble: 'unavailable' })
      return
    }
    next()
  }
  current = u
  startedAt = Date.now()
  set({ at: index, status: 'playing', waiting: false, trouble: null, loading: false })
  // A cancel and a speak in the same tick can lose the speak on some engines.
  setTimeout(() => {
    if (mine === token) s.speak(u)
  }, 30)
}

/** On to the next segment — or what a reply has added since — or the end. */
function next(): void {
  const job = state.job
  if (!job) return
  if (state.at + 1 < job.segments.length) return speak(state.at + 1)
  const more = job.more?.(job.segments.length)
  if (more?.segments.length) {
    // Quietly: `speak` says it, with the place moved on.
    state = { ...state, job: { ...job, segments: [...job.segments, ...more.segments] } }
    return speak(state.at + 1)
  }
  if (more?.waiting) {
    // A reply still being written: look again in a moment.
    set({ waiting: true })
    const n = job.n
    waitTimer = setTimeout(() => {
      if (state.status === 'playing' && state.job?.n === n) next()
    }, 900)
    return
  }
  stopReading()
}

/**
 * Some engines drop an utterance's `end`. While one is meant to be in the air
 * and the synthesizer says it is neither speaking nor about to, it ended.
 */
setInterval(() => {
  const s = synth()
  if (!s || state.status !== 'playing' || state.waiting || ended || !current || audio || state.loading) return
  if (Date.now() - startedAt < 2500) return
  if (!s.speaking && !s.pending) {
    ended = true
    next()
  }
}, 1000)

/* ---------- an ElevenLabs voice ---------- */

/** The audio playing, or paused, and the segment it says. */
let audio: HTMLAudioElement | null = null
let audioAt = -1
/** This reading's lines asked for, by segment: their audio, or why there is none. */
type Refused = { trouble: string; detail?: string }
let asked = new Map<number, Promise<{ url: string } | Refused>>()
let askedFor = 0

/** The ElevenLabs voice a segment is read in — its own language's, else the other's — or null with none picked. */
function cloudVoice(index: number): string | null {
  const job = state.job
  if (prefs.engine !== 'elevenlabs' || !job) return null
  const seg = job.segments[index]
  if (!seg) return null
  return voiceFor(prefs.eleven.voices, seg.lang)
}

function bridge(): { voiceSay?: (r: unknown) => Promise<{ audio: Uint8Array } | Refused> } {
  return ((globalThis as { lanes?: unknown }).lanes ?? {}) as { voiceSay?: (r: unknown) => Promise<{ audio: Uint8Array } | Refused> }
}

/** A segment's audio, asked for once per reading. */
function audioOf(index: number): Promise<{ url: string } | Refused> {
  const job = state.job
  if (!job) return Promise.resolve({ trouble: 'failed' })
  if (askedFor !== job.n) forgetAsked(job.n)
  const had = asked.get(index)
  if (had) return had
  const seg = job.segments[index]
  const voiceId = cloudVoice(index)
  const say = bridge().voiceSay
  const p: Promise<{ url: string } | Refused> =
    !seg || !voiceId || !say
      ? Promise.resolve({ trouble: 'failed' })
      : say({
          text: seg.text,
          lang: seg.lang,
          voiceId,
          model: prefs.eleven.model,
          before: job.segments[index - 1]?.text,
          after: job.segments[index + 1]?.text
        })
          .then((r) =>
            r && 'audio' in r
              ? { url: URL.createObjectURL(new Blob([r.audio as BlobPart], { type: 'audio/mpeg' })) }
              : { trouble: r?.trouble ?? 'failed', detail: r?.detail }
          )
          .catch(() => ({ trouble: 'failed' }))
  asked.set(index, p)
  return p
}

/** The lines from `index` on, asked for again when next wanted: a failed one is not kept as failed. */
function askAgainFrom(index: number): void {
  for (const [i, p] of asked) {
    if (i < index) continue
    asked.delete(i)
    void p.then((r) => 'url' in r && URL.revokeObjectURL(r.url))
  }
}

/** The audio asked for in a reading before this one: let go. */
function forgetAsked(n: number): void {
  for (const p of asked.values()) void p.then((r) => 'url' in r && URL.revokeObjectURL(r.url))
  asked = new Map()
  askedFor = n
}

function stopAudio(): void {
  if (!audio) return
  audio.onended = null
  audio.onerror = null
  audio.pause()
  audio = null
  audioAt = -1
}

function speakCloud(index: number): void {
  const job = state.job
  if (!job) return
  clearWait()
  const mine = ++token
  try {
    synth()?.cancel()
  } catch {
    // Nothing in the air to cancel.
  }
  current = null
  if (audio && audioAt === index) {
    // Paused on this very line: on from where it stopped.
    const a = audio
    hear(a, index, mine)
    a.playbackRate = state.rate
    set({ at: index, status: 'playing', waiting: false, trouble: null, loading: false })
    void a.play().catch(() => cloudFailed(index, 'failed', mine))
    return
  }
  stopAudio()
  ended = false
  set({ at: index, status: 'playing', waiting: false, trouble: null, loading: true, notice: null, noticeDetail: null })
  void audioOf(index).then((r) => {
    if (mine !== token || state.job?.n !== job.n) return
    if ('trouble' in r) return cloudFailed(index, r.trouble, mine, r.detail)
    const a = new Audio(r.url)
    a.playbackRate = state.rate
    a.preservesPitch = true
    hear(a, index, mine)
    audio = a
    audioAt = index
    startedAt = Date.now()
    set({ loading: false })
    void a.play().catch(() => cloudFailed(index, 'failed', mine))
    // The next two, asked for now, so the reading runs on without a gap.
    void audioOf(index + 1)
    void audioOf(index + 2)
  })
}

/** What a line's end and a line that will not play do — for this speaking of it only. */
function hear(a: HTMLAudioElement, index: number, mine: number): void {
  ended = false
  a.onended = () => {
    if (mine !== token || ended) return
    ended = true
    failures = 0
    next()
  }
  a.onerror = () => {
    if (mine === token) cloudFailed(index, 'failed', mine)
  }
}

/**
 * ElevenLabs could not say this line, after main asked again: the reading
 * pauses on it and the bar says why. Play asks for it again. No other voice
 * reads it in the meantime.
 */
function cloudFailed(index: number, trouble: string, mine: number, detail?: string): void {
  if (mine !== token || !state.job) return
  token++
  clearWait()
  stopAudio()
  askAgainFrom(index)
  heard = 0
  set({ at: index, status: 'paused', waiting: false, loading: false, notice: trouble, noticeDetail: detail || null })
}

/** How far into the segment being read: well under way, ⏮ goes to its own start. */
function underWay(): boolean {
  return audio ? audio.currentTime > 2 : heard - from > 24
}

/* ---------- what the controls do ---------- */

/** Read this, from segment `start`, in place of anything being read. */
export function startReading(job: ReadJob, start = 0): boolean {
  if (!synth() && prefs.engine !== 'elevenlabs') {
    set({ trouble: 'unavailable' })
    return false
  }
  failures = 0
  stopAudio()
  if (state.notice) state = { ...state, notice: null, noticeDetail: null }
  if (!job.segments.length) {
    // Nothing yet, but a reply on its way: wait for its first words.
    if (!job.more?.(0).waiting) return false
    token++
    try {
      synth()?.cancel()
    } catch {
      // Nothing to cancel.
    }
    state = { ...state, job: { ...job, n: ++jobs }, at: -1, status: 'playing' }
    next()
    return true
  }
  state = { ...state, job: { ...job, n: ++jobs }, at: Math.max(0, Math.min(start, job.segments.length - 1)) }
  speak(state.at)
  return true
}

export function pauseReading(): void {
  if (state.status !== 'playing') return
  const seg = state.job?.segments[state.at]
  // Where to take up again: the start of the word last heard.
  heard = seg ? wordStart(seg.text, heard) : 0
  token++
  clearWait()
  // An ElevenLabs line holds its own place.
  audio?.pause()
  try {
    synth()?.cancel()
  } catch {
    // Nothing to cancel.
  }
  set({ status: 'paused', waiting: false, loading: false })
}

export function resumeReading(): void {
  if (state.status !== 'paused' || !state.job) return
  if (!state.job.segments[state.at]) {
    // Paused while waiting for a reply's words: wait on.
    set({ status: 'playing' })
    next()
    return
  }
  speak(state.at, heard)
}

/** ⌥⌘R and the status bar's ‖: pause what is being read, or go on with it. */
export function toggleReading(): boolean {
  if (state.status === 'playing') pauseReading()
  else if (state.status === 'paused') resumeReading()
  else return false
  return true
}

export function stopReading(): void {
  token++
  clearWait()
  stopAudio()
  forgetAsked(-1)
  try {
    synth()?.cancel()
  } catch {
    // Nothing to cancel.
  }
  current = null
  set({ status: 'idle', job: null, at: 0, waiting: false, loading: false })
}

/**
 * A segment back or on. Paused, it moves the place and stays paused; back from
 * a segment well under way goes to its own start first, as a player's ⏮ does.
 */
export function skipReading(by: -1 | 1): void {
  const job = state.job
  if (!job) return
  const playing = state.status === 'playing'
  let to = state.at + by
  if (by < 0 && playing && underWay()) to = state.at
  to = Math.max(0, Math.min(to, job.segments.length - 1))
  if (by > 0 && state.at === job.segments.length - 1) {
    if (playing) {
      ended = true
      next()
    }
    return
  }
  if (playing) return speak(to)
  heard = 0
  stopAudio()
  set({ at: to })
}

export function setRate(rate: number): void {
  const was = state.status
  set({ rate })
  // An ElevenLabs line changes pace where it is.
  if (audio) {
    audio.playbackRate = rate
    return
  }
  if (was === 'playing' && state.job) {
    const seg = state.job.segments[state.at]
    speak(state.at, seg ? wordStart(seg.text, heard) : 0)
  }
}

export function clearTrouble(): void {
  if (state.trouble || state.notice) set({ trouble: null, notice: null, noticeDetail: null })
}

/* ---------- what ⌥⌘R reads when nothing is being read ---------- */

/**
 * Each pane body that can be read says what it would read: a note, the whole
 * of it or its selection; a thread, its latest reply. Keyed by the pane, and
 * taken back when the body goes.
 */
const sources = new Map<number, () => { job: ReadJob; start: number } | null>()

export function offerReading(pane: number, fn: () => { job: ReadJob; start: number } | null): () => void {
  sources.set(pane, fn)
  return () => {
    if (sources.get(pane) === fn) sources.delete(pane)
  }
}

/** ⌥⌘R: pause or go on; with nothing being read, read what pane `pane` shows. */
export function readOrToggle(pane: number): boolean {
  if (toggleReading()) return true
  const offer = sources.get(pane)?.() ?? null
  return offer ? startReading(offer.job, offer.start) : false
}

// A window going away takes its voice with it.
addEventListener('beforeunload', () => {
  stopAudio()
  try {
    synth()?.cancel()
  } catch {
    // Nothing to cancel.
  }
})
