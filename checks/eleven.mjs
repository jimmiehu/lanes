// READ ALOUD IN AN ELEVENLABS VOICE: WHAT IS ASKED, HOW CURL IS TOLD, WHAT AN ANSWER MEANS.
//
// src/shared/eleven.ts is the pure half of src/main/voice.ts. This holds it:
//
//   - a line asks for its words in a voice and a model, and nothing else: no
//     title, no path; the neighbours go along as context, trimmed;
//   - curl's config carries the key as a header, never on the command line,
//     escapes whatever the words hold, and is refused for any host but
//     api.elevenlabs.io over https (checks/no-network.mjs holds that too);
//   - the voices list is read safely, yours first, then the language's own;
//   - an answer's status and body say what went wrong in one word;
//   - a long paragraph is cut at sentences, and a key shows only its tail;
//   - a moment's trouble (busy, no answer) is asked again a few times, a
//     refusal is not; a language with no voice of its own takes the other's.
//
// Red before: there was no src/shared/eleven.ts.
//
//   node --experimental-strip-types checks/eleven.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const E = await import(join(here, '..', 'src/shared/eleven.ts'))

let pass = 0
let fail = 0
const say = (ok, what, got) => {
  if (ok) pass++
  else {
    fail++
    console.log('FAIL ' + what + (got === undefined ? '' : ` — got ${JSON.stringify(got)}`))
  }
}

/* ---------- a line ---------- */

const r = E.sayRequest({ text: 'Hello there.', lang: 'en', voiceId: 'Rachel00000000000001', model: 'eleven_multilingual_v2', before: 'x'.repeat(900), after: 'Next one.' })
const body = JSON.parse(r.body)
say(r.url === 'https://api.elevenlabs.io/v1/text-to-speech/Rachel00000000000001?output_format=mp3_44100_128', 'a line goes to its voice, as MP3', r.url)
say(JSON.stringify(Object.keys(body).sort()) === JSON.stringify(['model_id', 'next_text', 'previous_text', 'text']), 'the words, the model and the neighbours, nothing more', Object.keys(body))
say(body.previous_text.length === 600 && body.next_text === 'Next one.', 'the context is trimmed', body.previous_text.length)
const v4 = JSON.parse(E.sayRequest({ text: 'Hallo.', lang: 'de', voiceId: 'Lena0000000000000002', model: 'eleven_v4' }).body)
say(v4.language_code === 'de' && v4.model_id === 'eleven_v4', 'a model that is told the language, is told', v4)
say(E.modelOf('eleven_v9') === 'eleven_multilingual_v2' && E.modelOf('eleven_flash_v2_5') === 'eleven_flash_v2_5', 'a model not offered falls back to the default')
say(E.sayRequest({ text: 'a'.repeat(9000), lang: 'en', voiceId: 'Rachel00000000000001', model: 'eleven_flash_v2_5' }).body.length < 4700, 'a line is never longer than MAX_CHARS')

/* ---------- curl's config ---------- */

const KEY = 'sk_lanes_check_0123456789abcdef'
const tricky = 'She said "hi" \\ then\nleft\ttoo.'
const conf = E.curlConfig({ url: r.url, key: KEY, out: '/tmp/a b.mp3', body: JSON.stringify({ text: tricky }) })
say(conf.includes(`header = "xi-api-key: ${KEY}"`), 'the key is a header in the config', conf)
say(/^proto = "=https"$/m.test(conf) && /^max-time = 60$/m.test(conf), 'https only, and a time limit')
say(conf.includes('output = "/tmp/a b.mp3"'), 'the answer goes to the file named')
say(conf.split('\n').filter((l) => l.startsWith('data-binary')).length === 1 && !conf.includes('\nleft'), 'the words stay on one line of the config, escaped', conf)
// curl's own unquoting of a config value, as its docs give it: \" \\ \n \r \t.
const unquote = (q) => q.slice(1, -1).replace(/\\(["\\nrt])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t' })[c] ?? c)
const data = conf.split('\n').find((l) => l.startsWith('data-binary = ')).slice('data-binary = '.length)
say(JSON.parse(unquote(data)).text === tricky, 'and come back as they went', unquote(data))
const refused = (url, key = KEY) => {
  try {
    E.curlConfig({ url, key, out: '/tmp/x' })
    return false
  } catch {
    return true
  }
}
say(refused('https://evil.example.com/v2/voices') && refused('http://api.elevenlabs.io/v2/voices'), 'any host but ElevenLabs, or plain http, is refused')
say(refused('https://api.elevenlabs.io/v2/voices', 'has a "quote'), 'a key that could break the config is refused')
say(E.isKey(KEY) && !E.isKey('short') && !E.isKey('with space here 1234567'), 'what a key may be')
say(E.keyTail(KEY) === '…cdef', 'a key shows its last four', E.keyTail(KEY))

/* ---------- the voices ---------- */

const listed = E.voicesOf({
  voices: [
    { voice_id: 'Rachel00000000000001', name: 'Rachel', category: 'premade', labels: { accent: 'american' }, verified_languages: [{ language: 'en' }] },
    { voice_id: 'Lena0000000000000002', name: 'Lena', category: 'premade', labels: {}, verified_languages: [{ language: 'de-DE' }] },
    { voice_id: 'SimonClone0000000003', name: 'Mine', category: 'cloned' },
    { voice_id: 'bad id!', name: 'Broken' },
    { name: 'No id' },
    null
  ],
  has_more: true,
  next_page_token: 'abc'
})
say(listed.voices.length === 3 && listed.next === 'abc', 'voices with an id and a name, and the next page', listed)
say(JSON.stringify(listed.voices[1].langs) === '["de"]', 'a voice’s languages, as two letters', listed.voices[1].langs)
say(E.voicesForLang(listed.voices, 'de').map((v) => v.name).join() === 'Mine,Lena,Rachel', 'German: yours, then German ones, then the rest')
say(E.voicesForLang(listed.voices, 'en').map((v) => v.name).join() === 'Mine,Rachel,Lena', 'English the same way')
say(E.voicesOf({ voices: [], has_more: false, next_page_token: 'x' }).next === null, 'no more pages when it says so')
say(E.firstFor(listed.voices, 'de')?.name === 'Lena' && E.firstFor(listed.voices, 'en')?.name === 'Rachel', 'before one is picked: a voice made in the language')
say(E.firstFor([listed.voices[2]], 'de')?.name === 'Mine' && E.firstFor([], 'en') === null, 'else the first offered, else none')

/* ---------- what went wrong ---------- */

say(E.troubleOf(200, '') === null, 'a 200 is no trouble')
say(E.troubleOf(401, '{"detail":{"status":"invalid_api_key","message":"Invalid API key"}}') === 'key', 'a refused key')
say(E.troubleOf(401, '{"detail":{"status":"quota_exceeded","message":"This request exceeds your quota."}}') === 'quota', 'no characters left, though it comes as a 401')
say(E.troubleOf(404, '{"detail":{"status":"voice_not_found"}}') === 'voice', 'a voice that is gone')
say(E.troubleOf(429, '') === 'busy' && E.troubleOf(503, 'oops') === 'busy', 'too many, or a server down: busy')
say(E.troubleOf(0, '') === 'offline', 'no status at all: not reachable')

/* ---------- what ElevenLabs said, in its own words ---------- */
// "Did not answer as expected" told Simon nothing (30 Nov): the status and
// ElevenLabs' own message now go along, for Settings and the status bar.

say(E.troubleDetail(401, '{"detail":{"status":"invalid_api_key","message":"Invalid API key"}}') === 'HTTP 401 · invalid_api_key: Invalid API key', 'a refused key, in ElevenLabs’ words', E.troubleDetail(401, '{"detail":{"status":"invalid_api_key","message":"Invalid API key"}}'))
say(
  E.troubleDetail(401, '{"detail":{"status":"missing_permissions","message":"The API key you used is missing the permission voices_read to execute this operation."}}') ===
    'HTTP 401 · missing_permissions: The API key you used is missing the permission voices_read to execute this operation.',
  'a key without the permission, named'
)
const v422 = '{"detail":[{"type":"literal_error","loc":["body","model_id"],"msg":"Input should be a known model","input":"eleven_v9"}]}'
say(E.troubleDetail(422, v422) === 'HTTP 422 · model_id: Input should be a known model', 'a request it could not take: the field and why', E.troubleDetail(422, v422))
say(E.troubleDetail(400, '{"detail":"Bad things"}') === 'HTTP 400 · Bad things', 'a plain detail')
say(E.troubleDetail(400, '{"detail":{"code":"x","type":"y","message":"m"}}') === 'HTTP 400 · x: m', 'a code in place of a status')
say(E.troubleDetail(502, '<html><body><h1>502 Bad Gateway</h1></body></html>') === 'HTTP 502 · 502 Bad Gateway', 'a page from something in between: its words, not its tags', E.troubleDetail(502, '<html><body><h1>502 Bad Gateway</h1></body></html>'))
say(E.troubleDetail(500, '') === 'HTTP 500', 'no body: the status alone')
say(E.troubleDetail(0, '') === 'no answer: ElevenLabs could not be reached', 'no status: not reached')
const leaky = E.troubleDetail(401, '{"detail":{"status":"invalid_api_key","message":"Key sk_abc123DEF456 is not valid\nat all"}}')
say(!/sk_abc/.test(leaky) && !/\n/.test(leaky) && /sk_…/.test(leaky), 'a key echoed back is blanked, and the line is one line', leaky)
say(E.troubleDetail(400, JSON.stringify({ detail: 'x'.repeat(1000) })).length <= 'HTTP 400 · '.length + 200, 'and short')

/* ---------- a real account's list: tens of kilobytes ---------- */
// The stand-in list is as heavy as ElevenLabs' own, with every field a voice
// carries. Lanes cut answers at 2,000 characters, and a 932-byte stand-in hid
// that until a real list came (30 Nov). Read whole, all of it parses.

const { readFileSync } = await import('node:fs')
const listText = readFileSync(join(here, 'stand-ins/eleven-voices.json'), 'utf8')
say(listText.length > 20000, 'the stand-in list is as long as a real one', listText.length)
const real = E.voicesOf(JSON.parse(listText))
say(real.voices.length === 5 && real.next === null, 'and read whole: five voices, no next page', real.voices.length)
let cutParses = true
try {
  JSON.parse(listText.slice(0, 2000))
} catch {
  cutParses = false
}
say(!cutParses, 'cut at 2,000 characters it would not parse (the bug this guards)')

/* ---------- long lines, the cache ---------- */

const long = Array.from({ length: 300 }, (_, i) => `Sentence number ${i} goes here.`).join(' ')
const parts = E.chunks(long, 1000)
say(parts.every((p) => p.length <= 1000) && parts.join(' ') === long && parts.every((p) => p.endsWith('.')), 'a long paragraph, cut at sentences, nothing lost', parts.length)
say(JSON.stringify(E.chunks('Short.')) === '["Short."]', 'a paragraph goes whole')
const h = (s) => String(s.length) + s.slice(0, 3)
say(E.cacheName({ text: 'a', voiceId: 'V', model: 'm' }, h) !== E.cacheName({ text: 'a', voiceId: 'W', model: 'm' }, h), 'the same words in another voice are another line')

/* ---------- asked again, never another voice (10 Dec) ---------- */

say(E.retryAfter('busy', 1, 0) === 600 && E.retryAfter('busy', 2, 900) === 1500 && E.retryAfter('offline', 3, 3000) === 3500, 'busy or no answer: asked again, waiting longer each time')
say(E.retryAfter('busy', 4, 6000) === null, 'three tries again at most')
say(E.retryAfter('offline', 1, 60_000) === null && E.retryAfter('busy', 2, 24_000) === null, 'not again once the reader has waited long (curl gave up after its minute)')
say(['key', 'quota', 'voice', 'failed', 'off'].every((t) => E.retryAfter(t, 1, 0) === null), 'a refusal is said at once: asking again would not change it')
say(E.troubleOf(429, '{"detail":{"status":"too_many_concurrent_requests","message":"x"}}') === 'busy' && E.troubleOf(429, '{"detail":{"status":"system_busy","message":"x"}}') === 'busy', 'too many lines at once, or ElevenLabs busy: a moment\'s trouble')
say(E.voiceFor({ en: 'A', de: 'B' }, 'de') === 'B' && E.voiceFor({ en: 'A' }, 'de') === 'A' && E.voiceFor({ de: 'B' }, 'en') === 'B', 'a language without its own voice takes the other language\'s ElevenLabs voice')
say(E.voiceFor({}, 'en') === null && E.voiceFor({ en: '' }, 'en') === null, 'no voice picked at all: none, said as such')

console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
