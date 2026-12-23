import { meetingClock, meetingLength, readNoteMeta, noteHead, voiceNoteName, type MeetingMark, type NoteMeta } from './link.ts'

/**
 * RECORDINGS FROM THE PHONE, WRITTEN UP ON THE MAC: THE PURE HALF.
 *
 * Holding the dock's button on the iPhone records a long voice note or a
 * meeting in the room. The phone only records: it keeps the sound safe, sends
 * it here in pieces when it can reach the Mac (the same pieces a meeting has
 * always come in), and asks after it until the Mac says it is filed. Then, and
 * only then, it lets its copy go.
 *
 * Here the recording is written up by a speech model on this Mac (whisper.cpp,
 * src/main/recordings.ts), filed into the vault as a file of its own — a
 * meeting as a transcript beside the vault's other transcripts, a voice note
 * where the phone's voice notes go — and a thread is started on it at once, to
 * file it the way the vault files such things. The sound stays out of the
 * vault, in Lanes' own folder, for thirty days after it is filed, so a
 * transcript that went wrong can be done again; then it goes.
 *
 * This file holds what can be held without the app: what the phone may send,
 * what whisper.cpp writes, how its pieces become paragraphs, the file's name
 * and its words, and the prompt the thread is given.
 */

export type RecordingKind = 'meeting' | 'voice'

/** Days the Mac keeps a recording's sound after its words are filed. */
export const RECORDING_KEEP_DAYS = 30

/** Where a recording stands, as the phone and Settings are told. */
export type RecordingState = 'received' | 'writing' | 'filed' | 'cleared'

export interface RecordingStatus {
  id: string
  kind: RecordingKind
  title: string
  /** When it began. */
  at: number
  seconds: number
  state: RecordingState
  /** 0–100 while it is written up. */
  progress: number | null
  /** The vault path of its words, once filed. */
  file: string | null
  /** The thread started on it, if one was. */
  thread: string | null
  /** What holds it up, in words; null when nothing does. */
  trouble: string | null
}

/** What writes recordings up on the Mac (src/main/recordings.ts `engine`). */
export interface RecordingsEngine {
  cli: string | null
  model: string | null
  /** The voice-activity model: silence is cut before the model hears it, so it writes nothing into it. */
  vad: string | null
  convert: string | null
  ready: boolean
  /** Why it is not ready, in words. */
  why: string | null
  /** "Whisper large-v3-turbo". */
  provider: string | null
}

/** Settings → iPhone → Recordings. */
export interface RecordingsOverview {
  engine: RecordingsEngine
  /** The newest first, a few. */
  list: RecordingStatus[]
  /** Where meetings go now, and voice notes. */
  meetingsInto: string
  notesInto: string
  /** What a thread is told when Settings says nothing. */
  auto: Record<RecordingKind, string>
  /** Where the speech model is looked for. */
  whisperDir: string
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
/** Pieces to a recording, at most, as with meetings: 160 × 8 MB. */
const PARTS_MAX = 160
const TYPES: Readonly<Record<string, string>> = { 'audio/mp4': 'm4a', 'audio/wav': 'wav' }

export function isRecordingId(v: unknown): v is string {
  return typeof v === 'string' && ID.test(v)
}

export function recordingExt(type: string): string | null {
  return TYPES[type] ?? null
}

export interface RecordingAsk {
  id: string
  kind: RecordingKind
  /** As typed on the phone; may be empty. */
  title: string
  at: number
  seconds: number
  /** Pieces sent to /v1/meetings/part. */
  count: number
  /** SHA-256 of the whole recording, hex. */
  sha: string
  type: string
  marks: MeetingMark[]
  recovered: boolean
  meta: NoteMeta | null
  /** A lane's name, picked on the phone: a meeting's tag, as the vault tags transcripts by project. */
  lane: string | null
  /** The language, when the phone was told it; null lets the model hear it. */
  language: 'de' | 'en' | null
}

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

/** What the phone says about a recording it has sent all the pieces of; null when it says it wrong. */
export function readRecording(body: unknown): RecordingAsk | null {
  const b = obj(body)
  if (!isRecordingId(b.id)) return null
  if (b.kind !== 'meeting' && b.kind !== 'voice') return null
  if (typeof b.sha !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha)) return null
  if (typeof b.type !== 'string' || !(b.type in TYPES)) return null
  if (typeof b.count !== 'number' || !Number.isInteger(b.count) || b.count < 1 || b.count > PARTS_MAX) return null
  const title = typeof b.title === 'string' && b.title.length <= 300 ? b.title.replace(/\s+/g, ' ').trim() : ''
  const at = typeof b.at === 'number' && Number.isFinite(b.at) && b.at > 0 ? b.at : Date.now()
  const seconds = typeof b.seconds === 'number' && Number.isFinite(b.seconds) && b.seconds >= 0 ? Math.round(b.seconds) : 0
  const marks: MeetingMark[] = Array.isArray(b.marks)
    ? b.marks
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .filter((m) => typeof m.at === 'number' && Number.isFinite(m.at) && m.at >= 0)
        .map((m) => ({ at: Math.round(m.at as number), kind: m.kind === 'break' ? ('break' as const) : ('mark' as const) }))
        .slice(0, 500)
    : []
  const lane = typeof b.lane === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} _\-]{0,39}$/u.test(b.lane.trim()) ? b.lane.trim() : null
  const language = b.language === 'de' || b.language === 'en' ? b.language : null
  return {
    id: b.id,
    kind: b.kind,
    title,
    at,
    seconds,
    count: b.count,
    sha: b.sha,
    type: b.type,
    marks,
    recovered: b.recovered === true,
    meta: readNoteMeta(b.meta),
    lane,
    language
  }
}

/* ---------- what whisper.cpp writes ---------- */

/** A stretch of speech, in milliseconds from the start. */
export interface Segment {
  from: number
  to: number
  text: string
}

/** whisper-cli's `-oj` file: its segments and the language it heard; null when it is not one. */
export function readWhisper(json: unknown): { language: string | null; segments: Segment[] } | null {
  const j = obj(json)
  if (!Array.isArray(j.transcription)) return null
  const segments: Segment[] = []
  for (const s of j.transcription) {
    const o = obj(s)
    const off = obj(o.offsets)
    if (typeof o.text !== 'string' || typeof off.from !== 'number' || typeof off.to !== 'number') continue
    segments.push({ from: Math.max(0, off.from), to: Math.max(off.from, off.to), text: o.text })
  }
  const r = obj(j.result)
  const language = typeof r.language === 'string' && /^[a-z]{2,3}$/.test(r.language) ? r.language : null
  return { language, segments }
}

/**
 * Lines a speech model writes into silence and music, and nobody said: the
 * subtitle credits it learnt from television, a note in brackets. Dropped only
 * when that is all a piece says.
 */
const PHANTOM = [
  /^untertitel(ung)?\b.*\b(zdf|ard|amara|swr|wdr|ndr|br)\b/i,
  /^untertitel im auftrag/i,
  /^subtitles? by\b/i,
  /^\s*[[(][^\])]{0,40}[\])]\s*$/,
  /^[\s♪♫.…]*$/
]

/** The pieces worth keeping: trimmed, phantoms out, and one line said over and over said once. */
export function cleanSegments(segments: readonly Segment[]): Segment[] {
  const out: Segment[] = []
  for (const s of [...segments].sort((a, b) => a.from - b.from)) {
    const text = s.text.replace(/\s+/g, ' ').trim()
    if (!text || PHANTOM.some((re) => re.test(text))) continue
    const prev = out[out.length - 1]
    // A model stuck in a loop says one line again and again: once is what was said.
    if (prev && prev.text.toLowerCase() === text.toLowerCase()) {
      prev.to = Math.max(prev.to, s.to)
      continue
    }
    out.push({ from: s.from, to: s.to, text })
  }
  return out
}

interface Paragraph {
  from: number
  text: string
}

/**
 * Pieces gathered into paragraphs: a new one after a pause of two seconds, or
 * once one has run 45 seconds and a sentence ends, or at two minutes whatever.
 */
export function paragraphs(segments: readonly Segment[]): Paragraph[] {
  const out: Paragraph[] = []
  let cur: { from: number; to: number; parts: string[] } | null = null
  for (const s of segments) {
    if (cur) {
      const gap = s.from - cur.to
      const long = s.from - cur.from
      const ended = /[.!?…]["»”']?$/.test(cur.parts[cur.parts.length - 1] ?? '')
      if (gap >= 2000 || (long >= 45_000 && ended) || long >= 120_000) {
        out.push({ from: cur.from, text: cur.parts.join(' ') })
        cur = null
      }
    }
    if (!cur) cur = { from: s.from, to: s.to, parts: [] }
    cur.parts.push(s.text)
    cur.to = Math.max(cur.to, s.to)
  }
  if (cur) out.push({ from: cur.from, text: cur.parts.join(' ') })
  return out
}

/** A moment the phone marked, or where recording broke off, as a line between paragraphs. */
function markLine(m: MeetingMark): string {
  return m.kind === 'break'
    ? `*${meetingClock(m.at)} · recording paused: a call or another app took the microphone*`
    : `*${meetingClock(m.at)} · marked on the iPhone*`
}

/** The words with their times (a meeting), and the marks where they fall. */
export function timedText(paras: readonly Paragraph[], marks: readonly MeetingMark[]): string {
  const lines: string[] = []
  const left = [...marks].sort((a, b) => a.at - b.at)
  for (const p of paras) {
    while (left.length && left[0].at * 1000 <= p.from) lines.push(markLine(left.shift() as MeetingMark))
    lines.push(`**${meetingClock(p.from / 1000)}** ${p.text}`)
  }
  for (const m of left) lines.push(markLine(m))
  return lines.join('\n\n')
}

/** The words alone (a voice note): paragraphs, no times. */
export function plainText(paras: readonly Paragraph[]): string {
  return paras.map((p) => p.text).join('\n\n')
}

/* ---------- the file ---------- */

const two = (n: number): string => String(n).padStart(2, '0')

/** "21:17", "72:31": minutes and seconds, as the vault's transcripts give a length. */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${two(s % 60)}`
}

/** A title as the vault's transcript names spell it: lower case, words kept, umlauts too. */
export function titleSlug(title: string): string {
  return title
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')
}

/** A meeting's title: as typed, else "Meeting 2026-12-22 15.30" in the Mac's own time. */
export function recordingTitle(ask: { kind: RecordingKind; title: string; at: number }): string {
  const t = ask.title.replace(/^#+\s*/, '').replace(/[\/\\]+/g, '-').trim().slice(0, 120).trim()
  if (ask.kind === 'voice') return voiceNoteName(ask.at)
  if (t) return t
  const d = new Date(ask.at)
  return `Meeting ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`
}

/**
 * Its file's name. A meeting is named as the vault's transcripts are,
 * `20261222-153000-check-in-garden.md`, in the Mac's own time; one with no title
 * typed is `…-meeting.md`. A voice note is named as the phone's voice notes
 * always were, `voice-note-2026-12-22-15-30.md`. `n` above 1 is a second try
 * at a name that was taken.
 */
export function recordingFileName(ask: { kind: RecordingKind; title: string; at: number }, n = 1): string {
  const d = new Date(ask.at)
  const more = n > 1 ? `-${n}` : ''
  if (ask.kind === 'voice') {
    return `voice-note-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}-${two(d.getMinutes())}${more}.md`
  }
  const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
  return `${stamp}-${titleSlug(ask.title) || 'meeting'}${more}.md`
}

/** Says something in a header, quoted when YAML would read it as something else. */
function yaml(s: string): string {
  return /^[\p{L}\p{N}][\p{L}\p{N} ,.'()&\-–]*$/u.test(s) && !/^(yes|no|on|off|true|false|null|y|n)$/i.test(s) ? s : JSON.stringify(s)
}

/** The speech model by its file's name: `ggml-large-v3-turbo.bin` → "Whisper large-v3-turbo". */
export function providerName(model: string): string {
  const base = model.replace(/^.*[\/\\]/, '').replace(/\.bin$/i, '').replace(/^ggml-/i, '')
  return base ? `Whisper ${base}` : 'Whisper'
}

export interface Written {
  /** The words: paragraphs, with times for a meeting. */
  text: string
  language: string | null
  /** The model that wrote them, as the header names it. */
  provider: string
}

/** The line under the title: where it came from, when, where, how long, and what wrote it up. */
function stampLine(ask: RecordingAsk, provider: string): string {
  const parts = ['Recorded on the iPhone', ask.meta?.stamp?.replace(/[*_]/g, '') ?? null, meetingLength(ask.seconds), `written up on the Mac by ${provider}`]
  return `*${parts.filter(Boolean).join(' · ')}*`
}

/**
 * A meeting's transcript, as the vault's other transcripts are: a header with
 * its title, when it began (UTC), that it was a meeting, how long, what wrote
 * it up, its tags (`transcript`, and the lane picked on the phone) — then the
 * title and the words. Its own id rides along in the header, so a file written
 * just before Lanes stopped is known for this recording's and not written twice.
 */
export function meetingFile(ask: RecordingAsk, w: Written): string {
  const title = recordingTitle(ask)
  const head = [
    '---',
    `title: ${yaml(title)}`,
    `created_at: ${new Date(ask.at).toISOString().replace(/\.\d{3}Z$/, 'Z')}`,
    'source: meeting',
    `duration: "${durationText(ask.seconds)}"`,
    `provider: ${yaml(w.provider)}`,
    `tags: [${['transcript', ...(ask.lane ? [ask.lane] : [])].map((t) => JSON.stringify(t)).join(', ')}]`,
    'people: []'
  ]
  if (w.language) head.push(`language: ${w.language}`)
  if (ask.meta?.place) head.push(`place: ${yaml(ask.meta.place)}`)
  head.push('recorded_on: iPhone', `recording: ${ask.id}`, '---', '')
  const body = [`# ${title}`, '', stampLine(ask, w.provider), '']
  if (ask.recovered) body.push('*Lanes on the iPhone closed while this was recording; everything up to then is here.*', '')
  body.push(w.text.trim() || '*No words were heard in this recording.*', '')
  return head.join('\n') + '\n' + body.join('\n')
}

/** A voice note, as the phone's voice notes are: its header, "# Voice note …", then the words. */
export function voiceFile(ask: RecordingAsk, w: Written): string {
  const title = recordingTitle(ask)
  const meta: NoteMeta = ask.meta ?? { stamp: null, place: null, lat: null, lon: null, tags: [], phone: true }
  const lines = [`${noteHead(meta, ask.at)}# ${title}`, '', stampLine(ask, w.provider), '']
  if (ask.recovered) lines.push('*Lanes on the iPhone closed while this was recording; everything up to then is here.*', '')
  lines.push(w.text.trim() || '*No words were heard in this recording.*', '')
  return lines.join('\n')
}

/** Whether a file in the vault is this recording's own: its id in the header. */
export function isRecordingFile(raw: string, id: string): boolean {
  const end = raw.startsWith('---') ? raw.indexOf('\n---', 3) : -1
  const head = end === -1 ? raw.slice(0, 2000) : raw.slice(0, end)
  return new RegExp(`^recording: ${id}$`, 'm').test(head) || raw.includes(`<!-- recording ${id} -->`)
}

/* ---------- where it goes ---------- */

/** "inbox/voice-notes" → "inbox"; a folder at the top → "". */
function parentOf(folder: string): string {
  const f = folder.replace(/^\/+|\/+$/g, '')
  const cut = f.lastIndexOf('/')
  return cut === -1 ? '' : f.slice(0, cut)
}

/**
 * Where meetings go: the folder Settings names; else a `transcripts` folder
 * beside where the phone's notes go, when the vault has one (the vault's other
 * transcripts are there, and whatever files them looks there); else where the
 * phone's notes go.
 */
export function meetingsFolder(notesInto: string, meetingsInto: string, has: (folder: string) => boolean): string {
  const own = meetingsInto.trim().replace(/^\/+|\/+$/g, '')
  if (own) return own
  const notes = notesInto.trim().replace(/^\/+|\/+$/g, '')
  for (const name of ['transcripts', 'Transcripts']) {
    const beside = [parentOf(notes), name].filter(Boolean).join('/')
    if (has(beside)) return beside
  }
  return notes
}

/* ---------- the thread started on it ---------- */

/** The vault's own skills for this, by their names: what files a meeting, a voice note, and what tends the links. */
export function ownSkills(ids: readonly string[]): { meeting: string | null; voice: string | null; links: string | null } {
  const find = (re: RegExp): string | null => ids.find((id) => re.test(id)) ?? null
  return {
    meeting: find(/^(synthesis|synthesise|synthesize|meetings?|transcripts?)(-|$)/i),
    voice: find(/^voice(-?notes?)?$/i),
    links: find(/^(weave|tend|graph|links?|linking)(-|$)/i)
  }
}

/**
 * What the thread is told when nothing is typed in Settings: to file it with
 * the vault's own skills when it has them, by name; else the way the vault's
 * CLAUDE.md says such things are filed. The words themselves stay as they are.
 */
export function autoPrompt(kind: RecordingKind, skills: readonly string[]): string {
  const own = ownSkills(skills)
  const what = kind === 'meeting' ? 'A meeting I recorded on my iPhone' : 'A voice note I recorded on my iPhone'
  const skill = kind === 'meeting' ? own.meeting : own.voice
  const first = skill
    ? `Run the ${skill} skill on it now.`
    : kind === 'meeting'
      ? 'File it the way this vault files meeting transcripts, as CLAUDE.md says.'
      : 'Process it the way this vault processes voice notes, as CLAUDE.md says.'
  const then = own.links ? ` Then run the ${own.links} skill.` : ''
  const keep = kind === 'meeting' ? 'Leave the transcript itself as it is.' : 'Leave the note itself as it is.'
  return `${what} was just written up into {file}. ${first}${then} ${keep}`
}

/** The prompt with the file put in; an empty template is no thread. */
export function threadPrompt(template: string, file: string): string | null {
  const t = template.trim()
  if (!t) return null
  return t.includes('{file}') ? t.split('{file}').join(file) : `${t}\n\nThe file: ${file}`
}
