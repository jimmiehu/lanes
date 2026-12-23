/**
 * READ ALOUD IN AN ELEVENLABS VOICE: THE REQUESTS, AND WHAT COMES BACK.
 *
 * With Settings → Interface → Read aloud → Voices set to ElevenLabs, a line a
 * note or a thread reads is said by ElevenLabs' text-to-speech instead of the
 * Mac's voices — the words being read, one segment at a time, and nothing
 * else: no title, no path, no note around it. Off by default, and with no key
 * nothing is sent at all.
 *
 * Lanes' own code still makes no network call (checks/no-network.mjs): main
 * hands each request to `/usr/bin/curl`, as *Check for updates* hands its
 * fetch to git, and reads the audio back from a file. This module is the pure
 * half — what is asked, how curl is told, and what an answer means — so
 * checks/eleven.mjs can hold it in node. src/main/voice.ts runs it.
 *
 * API: https://elevenlabs.io/docs/api-reference/text-to-speech/convert and
 * https://elevenlabs.io/docs/api-reference/voices/search.
 */

/** The one host. Main refuses any other, whatever it is handed. */
export const ELEVEN_HOST = 'api.elevenlabs.io'

export type ElevenModel = 'eleven_multilingual_v2' | 'eleven_v4' | 'eleven_flash_v2_5'

/**
 * The models offered, best-suited to reading first. All three speak German
 * and English. Multilingual v2 is ElevenLabs' own default and made for long
 * reading; v4 is the newest and most expressive; Flash is quickest and costs
 * half as much a character.
 */
export const ELEVEN_MODELS: readonly ElevenModel[] = ['eleven_multilingual_v2', 'eleven_v4', 'eleven_flash_v2_5']

export function modelOf(v: unknown): ElevenModel {
  return ELEVEN_MODELS.includes(v as ElevenModel) ? (v as ElevenModel) : 'eleven_multilingual_v2'
}

/** Whether a string can be a voice's id: ElevenLabs' are 20 letters and digits. */
export function isVoiceId(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9]{8,40}$/.test(v)
}

/** Whether a string can be an API key: no space, no quote, nothing that could end a line of curl's config. */
export function isKey(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9_-]{16,200}$/.test(v)
}

/** The key as Settings shows it once it is kept: its last four characters, no more. */
export function keyTail(key: string): string {
  return key.length > 8 ? `…${key.slice(-4)}` : '…'
}

export interface SayRequest {
  text: string
  lang: 'en' | 'de'
  voiceId: string
  model: ElevenModel
  /** The segment before and after, so a sentence is spoken as part of a run, not alone. */
  before?: string
  after?: string
}

/** The longest line sent at once; a segment longer than this is cut at a sentence. */
export const MAX_CHARS = 4500

/** What is sent for a line: the URL and the JSON body. Nothing in it but the words and how to say them. */
export function sayRequest(r: SayRequest): { url: string; body: string } {
  const body: Record<string, unknown> = {
    text: r.text.slice(0, MAX_CHARS),
    model_id: r.model
  }
  // Context for the flow of a run, trimmed: it is not read, only listened to.
  if (r.before) body.previous_text = r.before.slice(-600)
  if (r.after) body.next_text = r.after.slice(0, 600)
  // Multilingual v2 takes its language from the words; the others are told.
  if (r.model !== 'eleven_multilingual_v2') body.language_code = r.lang
  return {
    url: `https://${ELEVEN_HOST}/v1/text-to-speech/${encodeURIComponent(r.voiceId)}?output_format=mp3_44100_128`,
    body: JSON.stringify(body)
  }
}

/** A string as curl's config file wants it inside double quotes. */
export function curlQuote(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`
}

/**
 * Curl's config for one request, read from its stdin (`curl -K -`), so the key
 * is never in the process list where `ps` would show it. Only https, only to
 * ELEVEN_HOST, no redirects followed, and a time limit.
 */
export function curlConfig(o: { url: string; key: string; out: string; body?: string; method?: 'GET' | 'POST' }): string {
  const u = new URL(o.url)
  if (u.protocol !== 'https:' || u.hostname !== ELEVEN_HOST || u.port) throw new Error('not ElevenLabs')
  if (!isKey(o.key)) throw new Error('not a key')
  const lines = [
    `url = ${curlQuote(u.toString())}`,
    `request = ${curlQuote(o.method ?? (o.body ? 'POST' : 'GET'))}`,
    `header = ${curlQuote(`xi-api-key: ${o.key}`)}`,
    `output = ${curlQuote(o.out)}`,
    'proto = "=https"',
    'silent',
    'show-error',
    'max-time = 60',
    'connect-timeout = 10',
    // The status, on stdout, for main to read.
    `write-out = ${curlQuote('%{http_code}')}`
  ]
  if (o.body !== undefined) {
    lines.push(`header = ${curlQuote('Content-Type: application/json')}`)
    lines.push(`header = ${curlQuote('Accept: audio/mpeg, application/json')}`)
    lines.push(`data-binary = ${curlQuote(o.body)}`)
  }
  return lines.join('\n') + '\n'
}

/* ---------- what comes back ---------- */

/** Why a line was not said: `off` is the switch, the rest ElevenLabs' answer, or none. */
export type ElevenTrouble = 'off' | 'key' | 'quota' | 'voice' | 'busy' | 'offline' | 'failed'

/** What a status and a body say went wrong, if anything. */
export function troubleOf(status: number, body: string): ElevenTrouble | null {
  if (status >= 200 && status < 300) return null
  if (!status) return 'offline'
  let detail = ''
  try {
    const j = JSON.parse(body) as { detail?: { status?: string; message?: string } | string }
    detail = typeof j.detail === 'string' ? j.detail : `${j.detail?.status ?? ''} ${j.detail?.message ?? ''}`
  } catch {
    detail = body.slice(0, 300)
  }
  if (/quota|credits|character_limit|exceeds your/i.test(detail)) return 'quota'
  if (status === 401 || status === 403) return 'key'
  if (status === 404 || /voice_not_found|voice.*not.*found/i.test(detail)) return 'voice'
  if (status === 429 || status >= 500) return 'busy'
  return 'failed'
}

/**
 * ASKED AGAIN, NOT SWAPPED FOR ANOTHER VOICE. A line that meets a moment's
 * trouble — more lines at once than the plan takes (429
 * too_many_concurrent_requests), ElevenLabs busy (429 system_busy, a 5xx),
 * no answer — is asked for again after a short wait, a few times, before the
 * reader is told it failed. A refusal (the key, the credits, the voice, a
 * request it cannot take) is said at once: asking again would not change it.
 * Simon, 10 Dec: "every now and then … it switches from the proper 11 Labs
 * voice to … the on-device voice … Make sure it's always the 11 Labs."
 */
export const RETRY_WAITS_MS: readonly number[] = [600, 1500, 3500]
/** No new try once a line has been asked for this long: a reader is waiting on it. */
export const RETRY_WITHIN_MS = 25_000

/** How long to wait before trying a line again, after `tries` tries that failed in `spentMs`; null for no new try. */
export function retryAfter(trouble: ElevenTrouble, tries: number, spentMs: number): number | null {
  if (trouble !== 'busy' && trouble !== 'offline') return null
  const wait = RETRY_WAITS_MS[tries - 1]
  if (wait === undefined || spentMs + wait > RETRY_WITHIN_MS) return null
  return wait
}

/**
 * The ElevenLabs voice a language is read in: its own, else the other
 * language's — any of ElevenLabs' voices speaks both — and null only with no
 * voice picked at all. Never the Mac's or the phone's own voice in its place.
 */
export function voiceFor(ids: Partial<Record<'en' | 'de', string | undefined>>, lang: 'en' | 'de'): string | null {
  return ids[lang] || ids[lang === 'de' ? 'en' : 'de'] || null
}

/**
 * What ElevenLabs said, in a line, for when one word is not enough: the
 * status and its own words — `HTTP 422 · invalid_voice_settings: …` — so a
 * failure can be told apart from a refused key without guessing. Nothing in it
 * but what came back; anything shaped like a key is blanked anyway.
 */
export function troubleDetail(status: number, body: string): string {
  if (!status) return 'no answer: ElevenLabs could not be reached'
  let said = ''
  try {
    const j = JSON.parse(body) as { detail?: unknown; message?: unknown; error?: unknown }
    const d = j.detail
    if (typeof d === 'string') said = d
    else if (Array.isArray(d)) {
      // A request ElevenLabs could not take: each field it named, and why.
      said = d
        .map((x) => {
          if (!x || typeof x !== 'object') return String(x)
          const e = x as { loc?: unknown; msg?: unknown }
          const where = Array.isArray(e.loc) ? e.loc.filter((l) => l !== 'body').join('.') : ''
          return [where, typeof e.msg === 'string' ? e.msg : ''].filter(Boolean).join(': ')
        })
        .filter(Boolean)
        .join('; ')
    } else if (d && typeof d === 'object') {
      const o = d as { status?: unknown; code?: unknown; type?: unknown; message?: unknown }
      said = [o.status ?? o.code ?? o.type, o.message].filter((x) => typeof x === 'string' && x).join(': ')
    } else if (typeof j.message === 'string') said = j.message
    else if (typeof j.error === 'string') said = j.error
  } catch {
    // Not JSON — a page from something in between, say: its words, not its tags.
    said = body.slice(0, 400).replace(/<[^>]*>?/g, ' ')
  }
  const clean = said
    .replace(/sk_[A-Za-z0-9]+/g, 'sk_…')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  return clean ? `HTTP ${status} · ${clean}` : `HTTP ${status}`
}

export interface ElevenVoice {
  id: string
  name: string
  /** The languages it is verified in, as two-letter codes, if ElevenLabs says. */
  langs: string[]
  /** premade, cloned, generated, professional. */
  category: string
  /** Accent or description, in a few words. */
  about: string
}

/** The voices out of a `GET /v2/voices` answer, the ones with an id and a name. */
export function voicesOf(json: unknown): { voices: ElevenVoice[]; next: string | null } {
  const j = (json ?? {}) as { voices?: unknown[]; next_page_token?: unknown; has_more?: unknown }
  const voices: ElevenVoice[] = []
  for (const raw of j.voices ?? []) {
    const v = (raw ?? {}) as Record<string, unknown>
    if (!isVoiceId(v.voice_id) || typeof v.name !== 'string') continue
    const verified = Array.isArray(v.verified_languages) ? (v.verified_languages as Record<string, unknown>[]) : []
    const labels = (v.labels ?? {}) as Record<string, unknown>
    const langs = [
      ...new Set(
        [...verified.map((l) => l.language), labels.language]
          .filter((l): l is string => typeof l === 'string')
          .map((l) => l.slice(0, 2).toLowerCase())
      )
    ]
    const about = [labels.accent, labels.description ?? labels.descriptive, labels.gender]
      .filter((x): x is string => typeof x === 'string' && x.length > 0)
      .slice(0, 2)
      .join(', ')
    voices.push({
      id: v.voice_id,
      name: v.name.trim().slice(0, 80),
      langs,
      category: typeof v.category === 'string' ? v.category : '',
      about
    })
  }
  const next = j.has_more !== false && typeof j.next_page_token === 'string' && j.next_page_token ? j.next_page_token : null
  return { voices, next }
}

/**
 * The voices worth offering for a language, in order: yours (cloned,
 * professional, generated) first, then those verified in the language, then
 * the rest — any of ElevenLabs' voices can speak any of its languages, only
 * some were made in it.
 */
export function voicesForLang(voices: ElevenVoice[], lang: 'en' | 'de'): ElevenVoice[] {
  const rank = (v: ElevenVoice): number => (v.category && v.category !== 'premade' ? 0 : v.langs.includes(lang) ? 1 : 2)
  return [...voices].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
}

/**
 * The voice a language gets before one is picked: one made in that language
 * — of ElevenLabs' own, the steadiest — else the first offered.
 */
export function firstFor(voices: ElevenVoice[], lang: 'en' | 'de'): ElevenVoice | null {
  const made = voices.filter((v) => v.langs.includes(lang))
  return made.find((v) => v.category === 'premade') ?? made[0] ?? voicesForLang(voices, lang)[0] ?? null
}

/**
 * A long segment cut into lines ElevenLabs takes at once, at sentence ends
 * where it can. Most segments are a paragraph and go whole.
 */
export function chunks(text: string, max = MAX_CHARS): string[] {
  if (text.length <= max) return [text]
  const out: string[] = []
  let rest = text
  while (rest.length > max) {
    const window = rest.slice(0, max)
    const cut = Math.max(window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? '))
    const at = cut > max / 3 ? cut + 1 : window.lastIndexOf(' ') > max / 3 ? window.lastIndexOf(' ') : max
    out.push(rest.slice(0, at).trim())
    rest = rest.slice(at).trim()
  }
  if (rest) out.push(rest)
  return out
}

/** A key for the cache of lines already heard: the same words in the same voice cost nothing twice. */
export function cacheName(r: Pick<SayRequest, 'text' | 'voiceId' | 'model'>, hash: (s: string) => string): string {
  return `${hash(`${r.model}\u0000${r.voiceId}\u0000${r.text}`)}.mp3`
}
