/*
 * `.ts` on the specifier, as doc.ts has it: this module imports values and has
 * to run under plain node for checks/read-aloud.mjs.
 */
import { parseNote, type NoteBlock } from './doc.ts'
import type { Run } from './blocks'
import type { Message } from './types'

/**
 * READING ALOUD: WHAT IS SAID, IN WHICH VOICE, AND WHERE ON THE PAGE IT IS.
 *
 * A note or a thread is turned into SEGMENTS — one per block the reader draws:
 * a paragraph, a heading, a list item, a quote, a table — each with the words
 * to say and the place it is drawn, so the window can wash the one being read.
 * The words are what the page SHOWS, not its markdown: a link says its label,
 * a `[[wikilink]]` the note's name, a bare address its site; code blocks,
 * images, rules, comments and front matter are passed over, since none of them
 * is prose and a voice spelling out a shell command helps nobody.
 *
 * Pure, so checks/read-aloud.mjs holds it in node. The speaking itself is the
 * Mac's own voices, through the window's speech synthesis
 * (renderer/src/lib/reader.ts): nothing here or there reaches the network.
 */

/** The two languages a voice is picked for. Anything else reads in the app's. */
export type SpeechLang = 'en' | 'de'

/**
 * Where a segment is drawn. A note's block by its source lines (`data-md-from`
 * / `data-md-to`, which READ wraps every block in); a reply's block by the
 * message's place in the thread, which of its prose runs (`piece`: 0 its
 * leading text, n the n-1th of its blocks) and the lines inside that run; your
 * own message by the characters of its literal text. Null for words with no
 * place of their own — a title the head says, a speaker named between turns.
 */
export type SpeakAt =
  | { block: { from: number; to: number } }
  | { msg: number; piece: number; block: { from: number; to: number } }
  | { msg: number; you: { start: number; end: number } }
  | null

export interface Segment {
  text: string
  at: SpeakAt
  lang: SpeechLang
}

/* ---------- the words ---------- */

/** A site's name, from an address: `https://www.github.com/x` → `github.com`. */
function hostOf(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** A note's name from its path: `projects/garden/raised-beds.md` → `raised beds`. */
function nameOf(path: string): string {
  const last = path.split('/').filter(Boolean).pop() ?? path
  return last.replace(/\.md$/i, '').replace(/[-_]+/g, ' ').trim()
}

const URLISH = /^(?:https?:\/\/|www\.)\S+$/i

/**
 * Text as a voice should meet it. Markup that got through as text — an HTML
 * tag, a comment, a footnote mark, a stray `**` — goes; an address becomes its
 * site; the arrows and dots prose uses as punctuation become a pause, which is
 * what they are when read, rather than "right arrow".
 */
export function tidy(s: string): string {
  return s
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // `<https://…>`, markdown's own link: its site, before tags are taken out.
    .replace(/<(https?:\/\/[^\s>]+)>/gi, (_, u: string) => hostOf(u))
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/\bhttps?:\/\/[^\s)>\]]+/gi, (u) => hostOf(u.replace(/[.,;:!?]+$/, '')))
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\s*(?:→|⇒|⟶|->|=>|·|•|\s\|\s)\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/,(\s*,)+/g, ',')
    // A pause after a full stop is the full stop's.
    .replace(/([.!?;:…])\s*,/g, '$1')
    .replace(/^[\s,]+|[\s,]+$/g, '')
}

/**
 * A full stop where a line ends without one, so a heading, a list item or a
 * table's row is heard as the end of something rather than run into the next.
 */
function stop(s: string): string {
  return !s || /[.!?:;…]["'”’»)]*$/.test(s) ? s : `${s}.`
}

/** A run of inline text, as it is drawn — and so as it is said. */
export function spokenRuns(runs: readonly Run[]): string {
  let out = ''
  for (const r of runs) {
    // A comment is an annotation on the words, not the words.
    if (r.comment !== undefined && !r.text) continue
    let s = r.text
    if (r.href) {
      // `![alt](src)`: the `!` is left in the run before. An image is not read.
      if (out.endsWith('!')) {
        out = out.slice(0, -1)
        continue
      }
      if (URLISH.test(s.trim())) s = hostOf(s.trim().startsWith('www.') ? `https://${s.trim()}` : s.trim())
    } else if (r.wiki && s === r.wiki && /[/.]/.test(s)) {
      // A path written out, which the page makes a link: the note's name.
      s = nameOf(s)
    } else if (r.code && /\//.test(s) && !/\s/.test(s)) {
      // A path in backticks: its last part is the name anybody would say.
      s = s.split('/').filter(Boolean).pop() ?? s
    }
    out += s
  }
  return tidy(out)
}

/* ---------- which language ---------- */

// The commonest words of each language, and only words the other does not
// also use: `was`, `so`, `also`, `an` and `will` are everyday German and
// everyday English, and counted for neither.
const DE_WORDS = new Set(
  'der die das und ist nicht ich du wir ihr sie es ein eine einen einem einer eines dem den des mit sich auf für von zu zum zur im auch noch wie wenn aber oder nur bei aus nach über unter vor sind hat haben habe hast bin bist wird werden kann können kannst muss musst soll sollte würde wäre dass als schon mal jetzt hier dann sehr mehr gibt uns mir dir mich dich kein keine diese dieser dieses wo warum heute morgen bitte danke doch ja nein weil damit dort denn wieder immer etwas alles sein seine ihre meine deine unsere ohne durch gegen zwischen bis seit während neue neuen gut geht machen gemacht'.split(
    ' '
  )
)
const EN_WORDS = new Set(
  'the and is are not you we they it a of to on for with that this were be been has have would can could should at by from but or if what when there their these those than just more very here then which who your our my me his her its into about how why today please thanks i do does did don only some any all out up now new like get use need want make see one'.split(
    ' '
  )
)

/**
 * What a text says in words, for telling its language: no code — a fenced
 * block, a span in backticks — no address, no path, no link's target, no tag.
 * Code is English whatever the reply around it is (`if`, `for`, `the`), and a
 * German answer about code was being read in English (Simon, 28 Nov).
 */
export function wordsOnly(text: string): string {
  return text
    .replace(/^(\s*)(```|~~~)[^\n]*\n[\s\S]*?(?:^\s*\2[^\n]*$|(?![\s\S]))/gm, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/\]\([^)\s]*\)/g, ']')
    .replace(/<[^>\n]{1,200}>/g, ' ')
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ')
    .replace(/\S*[/\\]\S*/g, ' ')
}

/** How many of each language's commonest words a text has, code left out. */
function leans(text: string): { de: number; en: number } {
  const words = wordsOnly(text)
  let de = 0
  let en = 0
  for (const w of words.toLowerCase().match(/\p{L}+/gu) ?? []) {
    if (DE_WORDS.has(w)) de++
    else if (EN_WORDS.has(w)) en++
  }
  // An umlaut or ß is German's own; a word with one counts for it too.
  de += Math.min(4, (words.match(/[äöüß]/gi) ?? []).length)
  return { de, en }
}

/**
 * German or English, from the words themselves: which of the two languages'
 * commonest words the text has more of. Null when it cannot tell — a line too
 * short, or a language that is neither — and the caller falls back to what it
 * knows: the message, the thread, or the app's own language.
 */
export function guessLang(text: string): SpeechLang | null {
  const { de, en } = leans(text)
  if (de + en < 3) return null
  if (de > en * 1.2) return 'de'
  if (en > de * 1.2) return 'en'
  return null
}

/**
 * The language one paragraph is read in, given the language around it — the
 * note's, or the message's. It leaves that language only when the paragraph
 * plainly is the other one: a quotation, a pasted passage. A German paragraph
 * with a few English words in it (`the bug`, `the reader`) stays German, so
 * the voice does not change accent halfway through a reply.
 */
export function langOf(text: string, around: SpeechLang): SpeechLang {
  const { de, en } = leans(text)
  const other = around === 'de' ? en : de
  const own = around === 'de' ? de : en
  if (other >= 4 && other >= own * 2.5 + 1) return around === 'de' ? 'en' : 'de'
  return around
}

/* ---------- a note ---------- */

/**
 * The note with its front matter blanked — the lines kept, empty, so every
 * block below still knows the source lines it came from.
 */
function withoutFront(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  if (lines[0]?.trim() !== '---') return lines.join('\n')
  const end = lines.findIndex((l, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(l))
  if (end === -1 || end > 80) return lines.join('\n')
  for (let i = 0; i <= end; i++) lines[i] = ''
  return lines.join('\n')
}

function blockSegments(
  blocks: readonly NoteBlock[],
  place: (b: NoteBlock) => SpeakAt,
  lang: SpeechLang,
  out: Segment[]
): void {
  for (const b of blocks) {
    let text = ''
    switch (b.kind) {
      case 'heading':
      case 'para':
      case 'quote':
      case 'task':
        text = spokenRuns(b.runs)
        break
      case 'item':
        text = spokenRuns(b.runs)
        // A numbered list says its numbers; a bullet is only a mark.
        // READ draws `01`, `02`: the number is said as a number.
        if (text && /^\d+$/.test(b.bullet)) text = `${Number(b.bullet)}. ${text}`
        break
      case 'table':
        text = [b.head, ...b.rows]
          .map((row) => stop(row.map((cell) => spokenRuns(cell)).filter(Boolean).join(', ')))
          .filter(Boolean)
          .join(' ')
        break
      case 'details': {
        const summary = spokenRuns(b.summary)
        if (summary) out.push({ text: stop(summary), at: null, lang: langOf(summary, lang) })
        blockSegments(b.blocks, place, lang, out)
        continue
      }
      // Code, a rule, another note embedded: nothing a voice should read out.
      default:
        continue
    }
    if (text) out.push({ text: stop(text), at: place(b), lang: langOf(text, lang) })
  }
}

/**
 * A note, read from its title down. `title` is what the head calls it, said
 * first when the note does not open on a `# ` line of its own (READ drops that
 * line under the head, so it has no place on the page, and is said with none).
 */
export function noteSegments(md: string, opts: { title?: string; lang: SpeechLang }): Segment[] {
  const body = withoutFront(md)
  const lang = guessLang(body) ?? opts.lang
  const blocks = parseNote(body)
  const out: Segment[] = []
  const first = blocks[0]
  const opensOnTitle = first?.kind === 'heading' && first.level === 1
  if (!opensOnTitle && opts.title?.trim()) out.push({ text: stop(tidy(opts.title)), at: null, lang })
  blockSegments(
    blocks,
    (b) => (opensOnTitle && b === first ? null : { block: { from: b.span.from, to: b.span.to } }),
    lang,
    out
  )
  return out
}

/**
 * Words picked out of a note — a selection — read as they are, with no place
 * on the page: the selection itself is what shows where they are. Markdown
 * from WRITE and the drawn words of READ both come out right.
 */
export function selectionSegments(text: string, fallback: SpeechLang): Segment[] {
  const lang = guessLang(text) ?? fallback
  const out: Segment[] = []
  blockSegments(parseNote(text), () => null, lang, out)
  return out
}

/* ---------- a thread ---------- */

/** Who is speaking, said where the reading crosses from one turn into the next. */
const SPEAKER: Record<SpeechLang, { you: string; claude: string }> = {
  en: { you: 'You wrote:', claude: 'Claude:' },
  de: { you: 'Du hast geschrieben:', claude: 'Claude:' }
}

/** The prose of a message, as one text — for guessing its language. */
function proseOf(m: Pick<Message, 'text' | 'blocks'>): string {
  return [m.text, ...m.blocks.map((b) => (b.kind === 'text' ? b.text : ''))].join('\n')
}

/** Your own message: literal, so read by its paragraphs, each by its characters. */
function youSegments(text: string, msg: number, lang: SpeechLang, out: Segment[]): void {
  // A fenced block is code even here, and not read.
  const re = /\n\s*\n/g
  let start = 0
  const parts: { start: number; end: number }[] = []
  for (let m = re.exec(text); m; m = re.exec(text)) {
    parts.push({ start, end: m.index })
    start = m.index + m[0].length
  }
  parts.push({ start, end: text.length })
  let fence = false
  for (const p of parts) {
    const raw = text.slice(p.start, p.end)
    const opens = (raw.match(/^\s*```/gm) ?? []).length
    const was = fence
    if (opens % 2) fence = !fence
    if (was || opens) continue
    const said = tidy(raw)
    if (said) out.push({ text: stop(said), at: { msg, you: p }, lang: langOf(said, lang) })
  }
}

/**
 * A thread from message `from` to its end: your messages and Claude's prose,
 * each turn after the first named by who said it. Tool calls, images, code
 * and quoted notes are passed over. `fallback` is the language a message is
 * read in when its own words cannot say: the message before, then the app's.
 */
export function threadSegments(
  messages: readonly Pick<Message, 'role' | 'text' | 'blocks'>[],
  from: number,
  fallback: SpeechLang
): Segment[] {
  const out: Segment[] = []
  // The thread's own language, from all of it — not the app's — is what a
  // message too short to tell is read in: an English Lanes reads a German
  // thread in German.
  let prev = guessLang(messages.map(proseOf).join('\n')) ?? fallback
  for (let i = Math.max(0, from); i < messages.length; i++) {
    const m = messages[i]
    const lang = guessLang(proseOf(m)) ?? prev
    prev = lang
    const mine: Segment[] = []
    if (m.role === 'you') {
      youSegments(m.text, i, lang, mine)
    } else {
      const pieces: { body: string; piece: number }[] = [{ body: m.text, piece: 0 }]
      m.blocks.forEach((b, j) => {
        if (b.kind === 'text') pieces.push({ body: b.text, piece: j + 1 })
      })
      for (const { body, piece } of pieces) {
        if (!body.trim()) continue
        blockSegments(parseNote(body), (b) => ({ msg: i, piece, block: { from: b.span.from, to: b.span.to } }), lang, mine)
      }
    }
    if (!mine.length) continue
    // The first turn read needs no name when it is Claude's: you asked for it.
    const named = i > from || m.role === 'you'
    if (named) mine[0] = { ...mine[0], text: `${SPEAKER[lang][m.role]} ${mine[0].text}` }
    out.push(...mine)
  }
  return out
}

/** The last of Claude's turns, by its place: what "read the latest reply" starts from. */
export function lastReply(messages: readonly Pick<Message, 'role'>[]): number {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'claude') return i
  return -1
}

/* ---------- which voice ---------- */

/** What a voice is, as `speechSynthesis.getVoices()` hands one over. */
export interface VoiceLike {
  name: string
  lang: string
  voiceURI: string
  localService: boolean
  default: boolean
}

/** The Mac's joke voices. Never picked for you; still there to pick. */
const NOVELTY =
  /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Pipe Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Deranged|Hysterical)\b/i
/** The small voices that came over from old speech engines: kept, ranked low. */
const PLAIN = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Fred|Ralph|Kathy|Junior)\b/i
/** Voices that read well, by name, for when nothing better is installed. */
const GOOD: Record<SpeechLang, RegExp> = {
  en: /^(Samantha|Daniel|Karen|Moira|Tessa|Ava|Allison|Serena|Alex|Tom|Evan|Nathan|Zoe|Susan|Kate|Oliver|Jamie)\b/i,
  de: /^(Anna|Petra|Markus|Yannick|Helena|Viktor|Martin|Sandra)\b/i
}

/**
 * Voices a Mac never comes with: they are there only because somebody
 * downloaded them in System Settings → Accessibility → Read & Speak (Spoken
 * Content before macOS 26) → ⓘ beside System voice → Manage
 * Voices, and every one of them is larger than the small voices a Mac ships
 * (Samantha, Daniel, Karen, Moira, Tessa, Anna in their smallest form). The
 * name alone says it, whether or not the Mac adds *(Premium)* to it — Chromium
 * hands over the name and nothing of the voice's size.
 */
const DOWNLOADED: Record<SpeechLang, RegExp> = {
  en: /^(Ava|Zoe|Allison|Evan|Nathan|Tom|Susan|Joelle|Noelle|Serena|Jamie|Kate|Oliver|Stephanie|Matilda|Lee|Isha|Fiona|Nicky)\b/i,
  de: /^(Petra|Markus|Viktor|Yannick)\b/i
}

/** The two sizes above the smallest, as the Mac names them, in English and German. */
const PREMIUM = /\(premium\)|\bpremium\b/i
const ENHANCED = /\((enhanced|erweitert|verbessert|optimiert)\)|\b(enhanced|erweitert|verbessert|optimiert)\b/i

/**
 * How good a voice is, as far as its name tells: `premium` and `enhanced` are
 * the Mac's own words for its larger voices; `downloaded` a voice no Mac comes
 * with, so one of those; `basic` the small voices a Mac ships with, which are
 * what makes reading aloud sound thin.
 */
export type VoiceTier = 'premium' | 'enhanced' | 'downloaded' | 'basic'

export function voiceTier(v: Pick<VoiceLike, 'name' | 'lang'>): VoiceTier {
  if (PREMIUM.test(v.name)) return 'premium'
  if (ENHANCED.test(v.name)) return 'enhanced'
  const l = voiceLang(v)
  if ((l === 'en' || l === 'de') && DOWNLOADED[l].test(v.name)) return 'downloaded'
  return 'basic'
}

/**
 * The voices worth downloading for a language, the best first: Apple's
 * Premium voices, free from Settings → Accessibility → Read & Speak →
 * System voice → Manage Voices. Named in Settings when the Mac has only
 * basic ones.
 */
export const WORTH_DOWNLOADING: Record<SpeechLang, readonly string[]> = {
  en: ['Ava', 'Zoe', 'Jamie', 'Serena'],
  de: ['Petra', 'Anna']
}

/** Whether the best a Mac has for a language is only a basic voice — or nothing. */
export function onlyBasic(voices: readonly VoiceLike[], lang: SpeechLang, prefer: readonly string[] = []): boolean {
  const best = pickVoice(voices, lang, null, prefer)
  return !best || voiceTier(best) === 'basic'
}

/** A voice's language, as the two letters a segment is tagged with. */
export function voiceLang(v: Pick<VoiceLike, 'lang'>): string {
  return v.lang.toLowerCase().split(/[-_]/)[0]
}

/**
 * The voices worth offering for a language: on this computer (never one that
 * speaks through a server), in that language, the best first, the joke ones
 * last.
 */
export function voicesFor(voices: readonly VoiceLike[], lang: SpeechLang, prefer: readonly string[] = []): VoiceLike[] {
  const region = prefer.find((tag) => tag.toLowerCase().startsWith(`${lang}-`))?.toLowerCase().replace('_', '-')
  const score = (v: VoiceLike): number => {
    let s = 0
    // A larger voice beats the Mac's default: the default is, more often than
    // not, the small voice the Mac came with.
    const tier = voiceTier(v)
    if (tier === 'premium') s += 45
    else if (tier === 'enhanced') s += 30
    else if (tier === 'downloaded') s += 25
    if (GOOD[lang].test(v.name)) s += 20
    if (v.default) s += 10
    if (region && v.lang.toLowerCase().replace('_', '-') === region) s += 5
    if (PLAIN.test(v.name)) s -= 15
    if (NOVELTY.test(v.name)) s -= 100
    return s
  }
  return voices
    .filter((v) => v.localService !== false && voiceLang(v) === lang)
    .map((v) => ({ v, s: score(v) }))
    .sort((a, b) => b.s - a.s || a.v.name.localeCompare(b.v.name))
    .map(({ v }) => v)
}

/**
 * The voice a segment is read in: the one picked in Settings for its
 * language, while that voice is still installed; otherwise the best of that
 * language's. Null when the Mac has none for it — the words then go out
 * tagged with the language, and the system reads them as it can.
 */
export function pickVoice(
  voices: readonly VoiceLike[],
  lang: SpeechLang,
  chosen?: string | null,
  prefer: readonly string[] = []
): VoiceLike | null {
  if (chosen) {
    const found = voices.find((v) => v.voiceURI === chosen || v.name === chosen)
    if (found && found.localService !== false) return found
  }
  return voicesFor(voices, lang, prefer).find((v) => !NOVELTY.test(v.name)) ?? null
}

/** The speeds offered, as the synthesizer's rate: 1 is the voice's own pace. */
export const SPEEDS = [0.8, 1, 1.2, 1.4, 1.7, 2] as const

/** A rate read from the state file: one of the speeds, or the voice's own pace. */
export function speedOf(v: unknown): number {
  return typeof v === 'number' && (SPEEDS as readonly number[]).includes(v) ? v : 1
}

/** `1.2×` — and `1,2×` in German. */
export function speedLabel(rate: number, lang: SpeechLang): string {
  const s = String(rate)
  return `${lang === 'de' ? s.replace('.', ',') : s}×`
}
