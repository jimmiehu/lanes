/**
 * THE PHONE LINK: LANES ON YOUR IPHONE, TALKING TO LANES ON THIS MAC.
 *
 * The iPhone app is a remote. Threads run here, in the vault, on the CLI and
 * the sign-ins this Mac has; the phone lists them, reads them, talks into
 * them, says yes to a Guarded question, reads notes and leaves voice notes.
 *
 * Lanes' own code still makes no network call (checks/no-network.mjs). With
 * Settings → iPhone switched on, main starts one program of its own, the link
 * (`link/lanes-link.mjs`), the way read aloud starts curl: the link listens on
 * this Mac's Tailscale address and nowhere else, asks every request for the
 * phone's key, and hands what it is asked to main as a line of JSON on its
 * stdin and stdout. Main answers from the same functions the window uses.
 * Switched off, the link is not running and nothing listens.
 *
 * This module is the pure half — the shapes on the wire, what a request from
 * the phone may say, the pairing link, the Tailscale address — so
 * checks/link.mjs can hold it in node. src/main/link.ts runs it.
 */
import type { Message, MessageBlock, PermissionRequest, StreamEvent } from './types'
import { quietLabel } from './asks.ts'

/** Where the link listens unless Settings says otherwise. */
export const LINK_PORT = 7861

/** The wire's version. The phone says which it speaks; a mismatch is said, not guessed around. */
export const LINK_VERSION = 1

/* ---------- where it listens ---------- */

/**
 * Tailscale gives every device an address from the carrier-grade NAT block,
 * 100.64.0.0/10. An address there on this Mac is its address on the tailnet —
 * reachable from your own devices and from nothing else.
 */
export function isTailnetAddress(ip: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (!m) return false
  const [a, b, c, d] = m.slice(1).map(Number)
  if ([a, b, c, d].some((n) => n > 255)) return false
  return a === 100 && b >= 64 && b <= 127
}

type Iface = { address: string; family: string | number; internal: boolean }

/** This Mac's tailnet address, from `os.networkInterfaces()`, or null when Tailscale is not up. */
export function tailnetAddress(ifaces: Record<string, Iface[] | undefined>): string | null {
  for (const list of Object.values(ifaces)) {
    for (const i of list ?? []) {
      const v4 = i.family === 'IPv4' || i.family === 4
      if (v4 && !i.internal && isTailnetAddress(i.address)) return i.address
    }
  }
  return null
}

/* ---------- the key, and pairing ---------- */

/** The phone's key: 32 random bytes, base64url. */
export function isToken(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{43}$/.test(v)
}

export interface Pairing {
  host: string
  port: number
  token: string
  /** What the phone calls this Mac. */
  name: string
}

/**
 * What the QR code in Settings → iPhone says, and what *Copy pairing link*
 * puts on the clipboard for the phone to paste: everything the phone needs,
 * in one line it can read with no question back.
 */
export function pairingLink(p: Pairing): string {
  const q = new URLSearchParams({ h: p.host, p: String(p.port), t: p.token, n: p.name.slice(0, 60) })
  return `lanes://pair?${q.toString()}`
}

export function readPairingLink(s: unknown): Pairing | null {
  if (typeof s !== 'string' || !s.startsWith('lanes://pair?')) return null
  const q = new URLSearchParams(s.slice('lanes://pair?'.length))
  const host = q.get('h') ?? ''
  const port = Number(q.get('p'))
  const token = q.get('t') ?? ''
  if (!host || !/^[A-Za-z0-9.:-]{1,253}$/.test(host)) return null
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null
  if (!isToken(token)) return null
  return { host, port, token, name: (q.get('n') ?? '').slice(0, 60) }
}

export function isPort(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1024 && v <= 65535
}

/** Where the link stands, as Settings → iPhone shows it. */
export type LinkState = 'off' | 'starting' | 'listening' | 'no-tailscale' | 'port-taken' | 'failed' | 'no-key'

export interface LinkStatus {
  state: LinkState
  host: string | null
  port: number
  /** Phones listening to the stream now. */
  phones: number
  /** The pairing link, while the link listens: what the QR code says. */
  pairing: string | null
  detail: string
}

/* ---------- what the phone is shown ---------- */

/** A Guarded question, as the phone asks it: out loud, with a yes and a not now. */
export interface PhoneAsk {
  /** The refusal's own id: an answer is held to it in main (cli.ts, `answer`). */
  id: string
  tool: string
  summary: string
  shell: boolean
}

export interface PhoneTool {
  name: string
  cmd: string
  running: boolean
}

export interface PhoneMessage {
  id: string
  role: 'you' | 'claude'
  /** The words, as markdown: what the phone shows, and what it reads aloud once it has taken the marks off. */
  text: string
  tools: PhoneTool[]
  at: number
  meta: string | null
}

export interface PhoneThread {
  id: string
  title: string
  lane: string | null
  touched: number
  /** A turn is running on the Mac now. */
  working: boolean
  /** A Guarded question waiting for a yes. */
  asks: PhoneAsk | null
  /** Its last word was yours: the turn is Claude's, or was left mid-thought. */
  waiting: boolean
}

export type PhoneEvent =
  | { type: 'started'; thread: string; at: number }
  | { type: 'message'; thread: string; message: PhoneMessage }
  | { type: 'patch'; thread: string; message: PhoneMessage }
  | { type: 'done'; thread: string; meta: string }
  | { type: 'ask'; thread: string; ask: PhoneAsk }
  | { type: 'error'; thread: string; text: string }
  /** The thread was asked to be read again from its transcript. */
  | { type: 'reread'; thread: string }
  /** The thread list moved: a thread started, ended, was named, or was filed. */
  | { type: 'threads' }

/** A block as words, for a phone that has no table, no code view and no image. */
function blockText(b: MessageBlock): string {
  switch (b.kind) {
    case 'text':
      return b.text
    case 'list':
      return b.items.map((it, i) => `${i + 1}. ${it}`).join('\n')
    case 'bullets':
      return b.items.map((it) => `- ${it}`).join('\n')
    case 'rule':
    case 'quote':
      return b.text ? `> ${b.text.replace(/\n/g, '\n> ')}` : ''
    case 'table':
      return [b.head.join(' · '), ...b.rows.map((r) => r.join(' · '))].join('\n')
    default:
      return ''
  }
}

/** A message's words: its own markdown when it kept it, else its text and blocks put back as near as they go. */
export function plainText(m: Message): string {
  if (typeof m.source === 'string' && m.source.trim()) return m.source
  const parts = [m.text, ...m.blocks.map(blockText)].filter((s) => s && s.trim())
  return parts.join('\n\n')
}

export function phoneMessage(m: Message): PhoneMessage {
  const tools: PhoneTool[] = []
  for (const b of m.blocks) {
    if (b.kind === 'tool') tools.push({ name: b.name, cmd: b.cmd, running: b.running === true })
    else if (b.kind === 'code') tools.push({ name: b.name, cmd: b.cmd, running: false })
  }
  // An answer to a question is said in a few words, not as the command it carried.
  const text = m.quiet ? quietLabel(m.quiet) : plainText(m)
  return { id: m.id, role: m.role, text, tools, at: m.timestamp, meta: m.meta }
}

export function phoneAsk(r: PermissionRequest): PhoneAsk | null {
  if (typeof r.id !== 'string') return null
  return { id: r.id, tool: r.tool, summary: r.summary, shell: r.shell }
}

/**
 * A thread's event, as the phone hears it — or null for one it has no use
 * for (the context meter, the usage windows, Continue on phone).
 */
export function phoneEvent(e: StreamEvent): PhoneEvent | null {
  switch (e.type) {
    case 'started':
      return { type: 'started', thread: e.sessionId, at: e.at }
    case 'message':
      return { type: 'message', thread: e.sessionId, message: phoneMessage(e.message) }
    case 'patch':
      // A follow-up's words alone: the phone has read the thread again since the answer they go on.
      return { type: 'patch', thread: e.sessionId, message: phoneMessage(e.more ?? e.message) }
    case 'done':
      return { type: 'done', thread: e.sessionId, meta: e.meta }
    case 'permission': {
      const ask = phoneAsk(e.request)
      return ask ? { type: 'ask', thread: e.sessionId, ask } : null
    }
    case 'error':
      return { type: 'error', thread: e.sessionId, text: e.message }
    case 'exit':
      return e.code === 0 || e.code === null ? null : { type: 'error', thread: e.sessionId, text: `claude stopped (${e.code})` }
    case 'reread':
      return { type: 'reread', thread: e.sessionId }
    default:
      return null
  }
}

/* ---------- what the phone may ask ---------- */

/** The most a phone sends in one message. A dictated paragraph is a few hundred characters. */
export const MAX_WORDS = 20_000

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

const words = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() && v.length <= MAX_WORDS ? v.trim() : null

/**
 * The phone's own id for something it sends (a note, a message, a photo), so that
 * a thing sent again because its answer was lost on the way is done once. The
 * phone keeps what it makes while the Mac is away and sends it when it is back:
 * the same id each time, however often it tries.
 */
export const readPhoneId = (v: unknown): string | null =>
  typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : null

export interface SendAsk {
  text: string
  /** Said from the phone while out: the thread runs with the on-the-go prompt. */
  onTheGo: boolean
  /** The phone's id for these words (see readPhoneId): sent twice, they go in once. */
  id: string | null
  /**
   * Photos and files that go with the words: vault paths, each already kept by
   * `/v1/attach`. The words name them too, under PHONE_FILES_LEAD, so the thread
   * can find them; a photo among them is also shown to Claude as it is, the way
   * a picture pasted on the Mac is.
   */
  files: string[]
}

/** The most photos and files one message from the phone carries. */
export const PHONE_FILES_MAX = 10

/**
 * The line a message from the phone names its photos and files under, one
 * `![[vault/path]]` to a line after it, below the words. The phone writes it;
 * the thread reads it as it reads an embed in a note.
 */
export const PHONE_FILES_LEAD = 'Attached from my iPhone:'

export function readSend(body: unknown): SendAsk | null {
  const b = obj(body)
  const text = words(b.text)
  if (!text) return null
  const files: string[] = []
  if (Array.isArray(b.files)) {
    for (const f of b.files.slice(0, PHONE_FILES_MAX)) {
      const p = readVaultAsk(f)
      if (p && !files.includes(p)) files.push(p)
    }
  }
  return { text, onTheGo: b.onTheGo !== false, id: readPhoneId(b.id), files }
}

export interface StartAsk extends SendAsk {
  /** The lane a new thread is filed into, by id; null leaves it to the notes it touches. */
  lane: string | null
}

export function readStart(body: unknown): StartAsk | null {
  const b = obj(body)
  const send = readSend(b)
  if (!send) return null
  const lane = typeof b.lane === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(b.lane) ? b.lane : null
  return { ...send, lane }
}

export function readAnswer(body: unknown): { id: string; yes: boolean } | null {
  const b = obj(body)
  if (typeof b.id !== 'string' || !b.id || b.id.length > 200) return null
  if (typeof b.yes !== 'boolean') return null
  return { id: b.id, yes: b.yes }
}

export function readSay(body: unknown): { text: string; lang: 'en' | 'de' } | null {
  const b = obj(body)
  const text = typeof b.text === 'string' && b.text.trim() && b.text.length <= 5000 ? b.text.trim() : null
  return text ? { text, lang: b.lang === 'de' ? 'de' : 'en' } : null
}

export function readVoiceNote(
  body: unknown
): { text: string; at: number; meta: NoteMeta | null; id: string | null } | null {
  const b = obj(body)
  const text = words(b.text)
  if (!text) return null
  const at = typeof b.at === 'number' && Number.isFinite(b.at) && b.at > 0 ? b.at : Date.now()
  return { text, at, meta: readNoteMeta(b.meta), id: readPhoneId(b.id) }
}

/* ---------- on the go ---------- */

/**
 * What a thread run from the phone is told, after Lanes' own words on pages.
 * It names the situation and leaves the manner to the person's own rule:
 * theirs, typed in Settings → iPhone, or one their CLAUDE.md already keeps
 * for when they are out.
 */
export const ON_THE_GO =
  'The person is on the go: they are talking to you from Lanes on their iPhone, by voice, and your replies are read aloud to them. If their instructions have a rule for when they are on the go or on the phone, follow it now. Otherwise keep replies short and easy to follow by ear: plain sentences, no tables, no code blocks, nothing they would hear as symbols.'

export function onTheGoPrompt(rule: unknown): string {
  const own = typeof rule === 'string' ? rule.trim().slice(0, 4000) : ''
  return own ? `${ON_THE_GO}\n\nTheir rule for this:\n${own}` : ON_THE_GO
}

/* ---------- voice notes ---------- */

const two = (n: number): string => String(n).padStart(2, '0')

/** "Voice note 2026-11-30 19.42", in the Mac's own time. */
export function voiceNoteName(at: number): string {
  const d = new Date(at)
  return `Voice note ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`
}

export function voiceNoteBody(name: string, text: string, meta: NoteMeta | null = null, at = Date.now()): string {
  return `${meta ? noteHead(meta, at) : ''}# ${name}\n\n${text.trim()}\n`
}

/* ---------- where a phone note came from ---------- */

/**
 * What the phone says about a note it starts: a line for under the title (when
 * and where, in the phone's own words), the place and the spot, its tags, and
 * that the phone started it. The Mac writes it into the note's header, so Lanes,
 * its search and Claude in any thread can tell a note from the phone.
 */
export interface NoteMeta {
  /** "Sat, 6 Dec 2026, 09:58 · Kreuzberg, Berlin", as the phone says it. */
  stamp: string | null
  place: string | null
  /** Where the phone was, to about 100 m; both or neither. */
  lat: number | null
  lon: number | null
  tags: string[]
  /** Started on the phone: `source: iPhone` in the header. */
  phone: boolean
}

const META_LINE = /^[^\n\r]{1,200}$/
const META_TAG = /^[\p{L}\p{N}][\p{L}\p{N}_\-/]{0,39}$/u

export function readNoteMeta(v: unknown): NoteMeta | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const m = v as Record<string, unknown>
  const line = (x: unknown): string | null => {
    if (typeof x !== 'string') return null
    const s = x.replace(/\s+/g, ' ').trim()
    return META_LINE.test(s) ? s : null
  }
  const spot = (x: unknown, max: number): number | null =>
    typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= max ? Math.round(x * 1000) / 1000 : null
  let lat = spot(m.lat, 90)
  let lon = spot(m.lon, 180)
  if (lat === null || lon === null) lat = lon = null
  const tags = Array.isArray(m.tags)
    ? [...new Set(m.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().replace(/^#+/, '')).filter((t) => META_TAG.test(t)))].slice(0, 10)
    : []
  return { stamp: line(m.stamp), place: line(m.place), lat, lon, tags, phone: m.phone === true }
}

/** Says something in a header, quoted when YAML would read it as something else. */
function yamlText(s: string): string {
  const plain = /^[\p{L}][\p{L}\p{N} ,.'()\-]*$/u.test(s) && !/^(yes|no|on|off|true|false|null|y|n)$/i.test(s)
  return plain ? s : JSON.stringify(s)
}

/**
 * A phone note's header: when it was started, that the phone started it, where,
 * and its tags. Nothing to say, no header.
 */
export function noteHead(meta: NoteMeta, at: number): string {
  if (!meta.phone && !meta.place && meta.lat === null && !meta.tags.length) return ''
  const d = new Date(at)
  const lines = ['---', `created: ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`]
  if (meta.phone) lines.push('source: iPhone')
  if (meta.place) lines.push(`place: ${yamlText(meta.place)}`)
  if (meta.lat !== null && meta.lon !== null) lines.push(`location: [${meta.lat}, ${meta.lon}]`)
  if (meta.tags.length) lines.push(`tags: [${meta.tags.join(', ')}]`)
  lines.push('---', '')
  return lines.join('\n')
}

/**
 * Whether a note says the phone started it: `source: iPhone` in its header, as
 * noteHead writes it (quoted or not, any case). Only the header is read, so a
 * body that merely mentions the words is not a phone note.
 */
export function fromPhone(raw: string): boolean {
  if (!raw.startsWith('---')) return false
  const end = raw.indexOf('\n---', 3)
  if (end === -1) return false
  return /^source:[^\S\n]*(["']?)iphone\1[^\S\n]*$/im.test(raw.slice(3, end))
}

/* ---------- a new note, written on the phone ---------- */

export interface NewNoteAsk {
  /** As typed; may be empty, and then the first line names the note. */
  title: string
  text: string
  /** A vault folder ('.' for the top), or null for where phone notes go. */
  folder: string | null
  at: number
  /** The phone's own name for this note, so a note sent twice (the answer lost on the way) is made once. */
  id: string | null
  meta: NoteMeta | null
}

/** A new note from the phone: a title or some words, and where it goes. */
export function readNewNote(body: unknown): NewNoteAsk | null {
  const b = obj(body)
  const title = typeof b.title === 'string' && b.title.length <= 300 ? b.title.trim() : ''
  const text = typeof b.text === 'string' && b.text.length <= MAX_WORDS ? b.text.trim() : ''
  if (!title && !text) return null
  let folder: string | null = null
  if (b.folder === '.') folder = '.'
  else if (b.folder !== undefined && b.folder !== null && b.folder !== '') {
    folder = readVaultAsk(b.folder)
    if (!folder) return null
  }
  const at = typeof b.at === 'number' && Number.isFinite(b.at) && b.at > 0 ? b.at : Date.now()
  return { title, text, folder, at, id: readPhoneId(b.id), meta: readNoteMeta(b.meta) }
}

/**
 * A new note's name and body. A typed title names it; with none, a short first line
 * does, as in Notes, and the rest is the body; a long first line stays in the body,
 * and the note is named by its minute. A slash would make a folder of the name.
 */
export function newNoteParts(ask: {
  title: string
  text: string
  at: number
  meta?: NoteMeta | null
}): { name: string; body: string; named: (name: string) => string } {
  const clean = (s: string): string =>
    s
      .replace(/^#+\s*/, '')
      .replace(/[\/\\:]+/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
  let name = clean(ask.title).slice(0, 120).trim()
  let rest = ask.text.trim()
  if (!name) {
    const cut = rest.indexOf('\n')
    const first = clean(cut === -1 ? rest : rest.slice(0, cut))
    if (first && first.length <= 80) {
      name = first
      rest = cut === -1 ? '' : rest.slice(cut + 1).trim()
    } else {
      const d = new Date(ask.at)
      name = `Note ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`
    }
  }
  // The header first, then the title; under it, when and where, as a quiet line.
  const head = ask.meta ? noteHead(ask.meta, ask.at) : ''
  const stamp = ask.meta?.stamp ? `*${ask.meta.stamp.replace(/[*_]/g, '')}*\n\n` : ''
  const named = (n: string): string => `${head}# ${n}\n\n${stamp}${rest ? `${rest}\n` : ''}`
  return { name, body: named(name), named }
}

/* ---------- a note changed on the phone ---------- */

/** The longest note the phone may write back, in characters: far past any note kept by hand. */
export const NOTE_EDIT_MAX = 1_000_000

export interface NoteEditAsk {
  path: string
  /** The note's words as the phone has them now, without front matter, as the note came. */
  body: string
  /**
   * When the note was last changed as the phone read it (its mtime). A write over a
   * change made since, on the Mac, by a thread or through Dropbox, is refused.
   */
  base: number
  /** The phone's id for this save: sent again after a lost answer, it is not a change made since. */
  id: string | null
}

/** A note's new words from the phone, and the version they were written over. */
export function readNoteEdit(body: unknown): NoteEditAsk | null {
  const b = obj(body)
  const path = readVaultAsk(b.path)
  if (!path || !path.toLowerCase().endsWith('.md')) return null
  if (typeof b.body !== 'string' || b.body.length > NOTE_EDIT_MAX) return null
  if (typeof b.base !== 'number' || !Number.isFinite(b.base) || b.base <= 0) return null
  return { path, body: b.body, base: b.base, id: readPhoneId(b.id) }
}

/* ---------- a photo or a recording, kept beside a note ---------- */

/** What the phone may keep in the vault, by its type: the file's extension, and what it is called. */
export const ATTACH_TYPES: Readonly<Record<string, { ext: string; kind: 'photo' | 'voice' | 'file' }>> = {
  'image/jpeg': { ext: 'jpg', kind: 'photo' },
  'image/png': { ext: 'png', kind: 'photo' },
  'audio/mp4': { ext: 'm4a', kind: 'voice' },
  // A PDF sent into a thread: kept so the thread can read it from the vault.
  'application/pdf': { ext: 'pdf', kind: 'file' }
}

/** A photo from the phone that goes to Claude as a picture too, by its extension: the API's own four. */
export const INLINE_IMAGE_TYPES: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp'
}

/** The largest photo shown to Claude as a picture; a larger one is named only, for the thread to read. */
export const INLINE_IMAGE_MAX = 3_750_000

/** The largest photo or recording the phone may send, once decoded. */
export const ATTACH_MAX = 12 * 1024 * 1024

/** The largest file a note's embed may show on the phone. */
export const MEDIA_MAX = 16 * 1024 * 1024

export interface AttachAsk {
  /** The note it belongs to, when the Mac has it already: it goes beside that note. */
  note: string | null
  /** For a note not yet made: as a new note's (`'.'` the top, null where phone notes go). */
  folder: string | null
  type: string
  /** Base64. */
  data: string
  at: number
  /** The phone's id for this file: sent twice, it is kept once. */
  id: string | null
  /**
   * The file name the phone gave it, as its note already embeds it (`![[name]]`):
   * a photo taken while the Mac was away is in the note before the Mac has it.
   * Null when the phone named none, or one the vault should not have.
   */
  name: string | null
}

/** A photo or a recording from the phone, as base64, and where it belongs. */
export function readAttach(body: unknown): AttachAsk | null {
  const b = obj(body)
  if (typeof b.type !== 'string' || !(b.type in ATTACH_TYPES)) return null
  if (typeof b.data !== 'string' || !b.data || b.data.length > Math.ceil(ATTACH_MAX / 3) * 4) return null
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) return null
  let note: string | null = null
  if (b.note !== undefined && b.note !== null && b.note !== '') {
    note = readVaultAsk(b.note)
    if (!note || !note.toLowerCase().endsWith('.md')) return null
  }
  let folder: string | null = null
  if (b.folder === '.') folder = '.'
  else if (b.folder !== undefined && b.folder !== null && b.folder !== '') {
    folder = readVaultAsk(b.folder)
    if (!folder) return null
  }
  const at = typeof b.at === 'number' && Number.isFinite(b.at) && b.at > 0 ? b.at : Date.now()
  return { note, folder, type: b.type, data: b.data, at, id: readPhoneId(b.id), name: attachName(b.name, b.type) }
}

/**
 * A file name from the phone for an attachment: one name, no folder, nothing hidden,
 * no character a vault or a wiki link minds, and the extension its type has.
 */
export function attachName(v: unknown, type: string): string | null {
  const kind = ATTACH_TYPES[type]
  if (!kind || typeof v !== 'string') return null
  const name = v.trim()
  if (!name || name.length > 120 || name.startsWith('.')) return null
  if (/[\/\\:\x00-\x1f\[\]|#^]/.test(name)) return null
  if (!name.toLowerCase().endsWith(`.${kind.ext}`)) return null
  return name
}

/** A photo's or a recording's file name: when it was made, to the second, and what it is. */
export function attachmentName(kind: string, at: number, ext: string): string {
  const d = new Date(at)
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
  return `${day} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())} ${kind}.${ext}`
}

/* ---------- a meeting, recorded on the phone ---------- */

/**
 * A MEETING comes from the phone in two steps. First its recording, in pieces
 * (`/v1/meetings/part`, as many as it takes, each kept by main until all are
 * there), then the meeting itself (`/v1/meetings`): main puts the pieces
 * together, checks them against the phone's SHA-256 of the whole, keeps the
 * recording in `attachments/` where phone notes go and writes a note that
 * embeds it. The phone sends the meeting again once it has written out what
 * was said, and the transcript goes into that note, where it said it would
 * follow. Both are safe to send twice: the phone's id for the meeting names
 * it, and main remembers which it filed.
 */

/** One piece of a recording, decoded; the phone sends 4 MB. */
export const MEETING_PART_MAX = 8 * 1024 * 1024
/** Pieces to a meeting, at most: 1.25 GB, three hours of the phone's WAV, days of m4a. */
export const MEETING_PARTS_MAX = 160
/** What a meeting's recording may be, and its extension. */
export const MEETING_TYPES: Readonly<Record<string, string>> = { 'audio/mp4': 'm4a', 'audio/wav': 'wav' }
/** The line a meeting's note holds until its transcript comes. */
export const TRANSCRIPT_WAITING = '_The transcript follows from the iPhone._'
/** The longest transcript, in characters: some fifteen hours of talk. */
export const TRANSCRIPT_MAX = 1_000_000

const MEETING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export interface MeetingPartAsk {
  id: string
  index: number
  /** Base64. */
  data: string
}

export function readMeetingPart(body: unknown): MeetingPartAsk | null {
  const b = obj(body)
  if (typeof b.id !== 'string' || !MEETING_ID.test(b.id)) return null
  if (typeof b.index !== 'number' || !Number.isInteger(b.index) || b.index < 0 || b.index >= MEETING_PARTS_MAX) return null
  if (typeof b.data !== 'string' || !b.data || b.data.length > Math.ceil(MEETING_PART_MAX / 3) * 4) return null
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) return null
  return { id: b.id, index: b.index, data: b.data }
}

export interface MeetingMark {
  /** Seconds into the meeting. */
  at: number
  /** Marked by hand, or where recording broke off (a call took the microphone). */
  kind: 'mark' | 'break'
}

export interface MeetingAsk {
  id: string
  /** As typed on the phone; may be empty. */
  title: string
  /** When it began. */
  at: number
  /** Seconds recorded. */
  seconds: number
  /** Pieces of the recording. */
  count: number
  /** SHA-256 of the whole recording, hex. */
  sha: string
  type: string
  marks: MeetingMark[]
  /** What was said, once the phone has written it out. */
  text: string | null
  /** Or why there is none. */
  noText: string | null
  language: 'de' | 'en' | null
  /** Lanes on the phone stopped while it recorded: everything up to then is here. */
  recovered: boolean
  meta: NoteMeta | null
}

export function readMeeting(body: unknown): MeetingAsk | null {
  const b = obj(body)
  if (typeof b.id !== 'string' || !MEETING_ID.test(b.id)) return null
  if (typeof b.sha !== 'string' || !/^[0-9a-f]{64}$/.test(b.sha)) return null
  if (typeof b.type !== 'string' || !(b.type in MEETING_TYPES)) return null
  if (typeof b.count !== 'number' || !Number.isInteger(b.count) || b.count < 1 || b.count > MEETING_PARTS_MAX) return null
  const title = typeof b.title === 'string' && b.title.length <= 300 ? b.title.trim() : ''
  const at = typeof b.at === 'number' && Number.isFinite(b.at) && b.at > 0 ? b.at : Date.now()
  const seconds = typeof b.seconds === 'number' && Number.isFinite(b.seconds) && b.seconds >= 0 ? Math.round(b.seconds) : 0
  const marks: MeetingMark[] = Array.isArray(b.marks)
    ? b.marks
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .filter((m) => typeof m.at === 'number' && Number.isFinite(m.at) && m.at >= 0)
        .map((m) => ({ at: Math.round(m.at as number), kind: m.kind === 'break' ? ('break' as const) : ('mark' as const) }))
        .slice(0, 500)
    : []
  const text = typeof b.text === 'string' && b.text.trim() && b.text.length <= TRANSCRIPT_MAX ? b.text.trim() : null
  const noText = !text && typeof b.noText === 'string' && b.noText.trim() ? b.noText.replace(/\s+/g, ' ').trim().slice(0, 300) : null
  const language = b.language === 'de' || b.language === 'en' ? b.language : null
  return { id: b.id, title, at, seconds, count: b.count, sha: b.sha, type: b.type, marks, text, noText, language, recovered: b.recovered === true, meta: readNoteMeta(b.meta) }
}

/** 4:05, 12:40, 1:02:09: as the phone writes the times in a transcript. */
export function meetingClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h > 0 ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`
}

/** "45 s", "52 min", "1 h 05 min". */
export function meetingLength(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s} s`
  const min = Math.round(s / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${two(min % 60)} min`
}

/** Its title, as a note may be named; with none, "Meeting 2026-12-07 17.40". */
export function meetingName(ask: { title: string; at: number }): string {
  const t = ask.title
    .replace(/^#+\s*/, '')
    .replace(/[\/\\:]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
    .trim()
  if (t) return t
  const d = new Date(ask.at)
  return `Meeting ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}`
}

/** What goes where the transcript is: the words, or why there are none, in italics. */
export function meetingWords(ask: { text: string | null; noText: string | null }): string | null {
  if (ask.text) return ask.text
  if (ask.noText) return `*${ask.noText.replace(/[*_]/g, '')}*`
  return null
}

/**
 * A meeting's note: its header, title, when and how long, the recording, the
 * moments marked, and the transcript — or the line that says it follows.
 */
export function meetingNoteBody(name: string, ask: MeetingAsk, audio: string): string {
  const head = ask.meta ? noteHead(ask.meta, ask.at) : ''
  const when = [ask.meta?.stamp?.replace(/[*_]/g, ''), meetingLength(ask.seconds)].filter(Boolean).join(' · ')
  const lines = [`${head}# ${name}`, '', `*${when}*`, '', `![[${audio}]]`, '']
  if (ask.recovered) lines.push('*Lanes on the iPhone closed while this was recording; everything up to then is here.*', '')
  if (ask.marks.length) {
    lines.push('## Marks', '')
    for (const m of ask.marks) lines.push(`- **${meetingClock(m.at)}**${m.kind === 'break' ? ' · recording paused (a call or another app took the microphone)' : ''}`)
    lines.push('')
  }
  lines.push('## Transcript', '', meetingWords(ask) ?? TRANSCRIPT_WAITING, '')
  return lines.join('\n')
}

/** A meeting's note with its transcript in, where it said it would follow; else at the end. */
export function fillTranscript(body: string, words: string): string {
  const at = body.indexOf(TRANSCRIPT_WAITING)
  if (at !== -1) return body.slice(0, at) + words + body.slice(at + TRANSCRIPT_WAITING.length)
  return `${body.replace(/\s*$/, '')}\n\n## Transcript\n\n${words}\n`
}

/* ---------- pages: the vault's artifacts, on the phone ---------- */

/**
 * A PAGE'S PHONE VERSION. Beside `plan.html`, a file called `plan.mobile.html`
 * is the same page made for a phone: the phone opens that one, and the Mac
 * goes on drawing `plan.html`. They are one page — one row in the phone's
 * list, one star, one home, and one log of acts and one kept state, the main
 * page's, so whatever reads its acts hears the phone too. A phone version with
 * no main page beside it is a page of its own.
 */
const MOBILE = /\.mobile(\.html?)$/i

/** `plan.mobile.html` → `plan.html`; null for a path that is no phone version. */
export function mainOfMobile(path: string): string | null {
  return MOBILE.test(path) ? path.replace(MOBILE, '$1') : null
}

/** A page as the phone lists it. */
export interface PhonePage {
  /** The main page's path: what a star, home, acts and state are kept under. */
  path: string
  title: string
  folder: string
  edited: number
  /** Its phone version, when it has one: what the phone opens. */
  mobile: string | null
}

export interface PhonePages {
  /** Settings → Interface → Home, when it names a page. */
  home: string | null
  /** The starred pages, in the order the Mac counts them (⌥⌘1–9). */
  starred: string[]
  /** Every page, newest first. */
  pages: PhonePage[]
  /** Settings → Safety → *Let artifacts load from the web*. */
  web: boolean
}

type PageEntry = { path: string; title: string; folder: string; edited: number }

/**
 * The vault's pages as the phone lists them: each phone version folded into
 * its main page (which takes the newer of the two times), the rest as they
 * are, newest first and at most `max`. `marks` is the Mac's one store of
 * stars, for threads, notes and pages alike: only pages that are in the list
 * are starred here, each once, in the Mac's order. A home that is no page of
 * the vault now is none.
 */
export function phonePages(list: readonly PageEntry[], marks: readonly string[], home: string | null, web: boolean, max = 500): PhonePages {
  const paths = new Set(list.map((p) => p.path))
  const out = new Map<string, PhonePage>()
  for (const p of list) {
    const main = mainOfMobile(p.path)
    if (main === null || !paths.has(main)) {
      const have = out.get(p.path)
      out.set(p.path, { path: p.path, title: p.title, folder: p.folder, edited: Math.max(p.edited, have?.edited ?? 0), mobile: have?.mobile ?? null })
    }
  }
  for (const p of list) {
    const main = mainOfMobile(p.path)
    if (main === null || !paths.has(main)) continue
    const row = out.get(main)
    if (row) {
      row.mobile = p.path
      row.edited = Math.max(row.edited, p.edited)
    }
  }
  const pages = [...out.values()].sort((a, b) => b.edited - a.edited).slice(0, max)
  const listed = new Set(pages.map((p) => p.path))
  // A phone version starred, or made home, stands for its main page.
  const asListed = (m: string | null): string | null => {
    if (!m) return null
    if (listed.has(m)) return m
    const main = mainOfMobile(m)
    return main !== null && listed.has(main) ? main : null
  }
  const starred: string[] = []
  for (const m of marks) {
    const p = asListed(m)
    if (p && !starred.includes(p)) starred.push(p)
  }
  return { home: asListed(home), starred, pages, web }
}

/**
 * The page whose acts and state a page's are: a phone version's main page,
 * when that is there; else the page itself.
 */
export function pageOwner(path: string, exists: (p: string) => boolean): string {
  const main = mainOfMobile(path)
  return main !== null && exists(main) ? main : path
}

/** The scheme the phone's web view loads pages from. Never seen on the wire: the phone asks for each file by its path. */
export const PHONE_SCHEME = 'lanes-page'

/**
 * The policy a page is shown under on the phone: the Mac's (`artifactCsp`,
 * src/shared/artifacts.ts) on the phone's own scheme. Its own files, inline
 * scripts and styles, no connection, no frame, no form posting, no `<base>`;
 * with the web switched on, `https:` too.
 */
export function phonePageCsp(web: boolean): string {
  const s = `${PHONE_SCHEME}:`
  const w = web ? ' https:' : ''
  return [
    `default-src ${s}`,
    `script-src ${s} 'unsafe-inline'${w}`,
    `style-src ${s} 'unsafe-inline'${w}`,
    `img-src ${s} data: blob:${w}`,
    `font-src ${s} data:${w}`,
    `media-src ${s} data: blob:${w}`,
    web ? 'connect-src https:' : "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'"
  ].join('; ')
}

/** The largest file the phone is handed: a page, a script, a picture. */
export const PAGE_FILE_MAX = 8 * 1024 * 1024

/** A vault path as the phone may ask for it: words, slashes, no `..`, no hidden part. What it names is main's to judge after. */
export function readVaultAsk(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const p = v.replace(/^\/+/, '')
  if (!p || p.length > 1000 || p.includes('\0') || p.includes('\\')) return null
  if (p.split('/').some((s) => s === '' || s === '.' || s === '..' || s.startsWith('.'))) return null
  return p
}

/** An act from a page on the phone: which page, and the intent as the page's agent made it a string (read by main, `readIntent`). */
export function readPageAct(body: unknown): { path: string; intent: string } | null {
  const b = obj(body)
  const path = readVaultAsk(b.path)
  if (!path || typeof b.intent !== 'string' || !b.intent || b.intent.length > 4096) return null
  return { path, intent: b.intent }
}

/** What a page on the phone keeps: which page, and its value as a string of JSON (read by main, `readPageState`). */
export function readPageKeep(body: unknown): { path: string; value: string } | null {
  const b = obj(body)
  const path = readVaultAsk(b.path)
  if (!path || typeof b.value !== 'string' || b.value.length > 64 * 1024) return null
  return { path, value: b.value }
}

/** A star put on or taken off a page from the phone: which page, and which way. */
export function readPageStar(body: unknown): { path: string; on: boolean } | null {
  const b = obj(body)
  const path = readVaultAsk(b.path)
  if (!path || typeof b.on !== 'boolean') return null
  return { path, on: b.on }
}

/**
 * The Mac's one store of stars (`marks`) with a page starred or not, as the
 * phone asked. `path` is the main page's (`pageOwner`). On, a page already
 * starred — itself, or by its phone version — keeps its place; a new star goes
 * last, as a star put on at the Mac does. Off takes off both.
 */
export function starPage(marks: readonly string[], path: string, on: boolean): string[] {
  const its = (m: string): boolean => m === path || mainOfMobile(m) === path
  if (on) return marks.some(its) ? [...marks] : [...marks, path]
  return marks.filter((m) => !its(m))
}

/** A note or a page a thread worked on, for the strip at the top of the thread on the phone. */
export interface PhoneLinked {
  path: string
  title: string
  kind: 'note' | 'page'
  /** What the thread did with it: "written", "read", "mentioned". */
  why: string
}
