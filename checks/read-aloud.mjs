// WHAT READ ALOUD SAYS, IN WHICH VOICE, AND WHERE ON THE PAGE IT IS.
//
// src/shared/speech.ts turns a note or a thread into segments — one per block
// the page draws — with the words a voice should say and the place each is
// drawn, and picks the voice. This holds it to that:
//
//   - a note is read from its title down: the `# ` line once, a link by its
//     label, an address by its site, a `[[wikilink]]` by its name, a path by
//     its last part; front matter, code, images, rules, comments and HTML are
//     not read; a numbered list says its numbers; each block knows its lines;
//   - a thread is read from a message on: your turns by their paragraphs and
//     characters, Claude's by the runs of prose between tool calls, each turn
//     after the first named, the first named only when it is yours; a fenced
//     block in your turn is not read; the latest reply is found;
//   - German or English is told from the words, and a short line falls back;
//   - the voice is the one picked while it is installed, else the best of the
//     language's — never one that speaks through a server, never a joke voice.
//
// Red before: there was no src/shared/speech.ts.
//
//   node --experimental-strip-types checks/read-aloud.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const sp = await import(join(here, '..', 'src/shared/speech.ts'))

let pass = 0
let fail = 0
const say = (ok, what, got) => {
  if (ok) pass++
  else {
    fail++
    console.log('FAIL ' + what + (got === undefined ? '' : ` — got ${JSON.stringify(got)}`))
  }
}

/* ---------- a note ---------- */

const NOTE = [
  '---', //                0
  'tags: [garden]', //     1
  '---', //                2
  '# Raised beds', //      3
  '', //                   4
  'The **beds** are [[projects/garden/raised-beds|raised]], see [the plan](https://www.example.com/plan?x=1) and https://docs.example.org/a/b.', // 5
  '', //                   6
  '## Plan', //            7
  '- check `src/main/index.ts` and projects/garden/soil-test.md', // 8
  '1. first', //           9
  '2. second', //          10
  '', //                   11
  '```sh', //              12
  'npm ci --never-read', // 13
  '```', //                14
  '', //                   15
  '| Bed | Crop |', //      16
  '|---|---|', //          17
  '| North | Kale |', //   18
  '', //                   19
  '![a photo](photo.png) After the photo, {==these words==}{>>a comment<<} stay. <!-- hidden --> → next', // 20
  '', //                   21
  '---', //                22
  '', //                   23
  '> A quote, read.' //    24
].join('\n')

const segs = sp.noteSegments(NOTE, { title: 'Raised beds', lang: 'de' })
const texts = segs.map((s) => s.text)
say(texts[0] === 'Raised beds.', 'the title first, once', texts[0])
say(segs[0].at === null, 'the title READ drops under the head has no place of its own', segs[0].at)
say(texts.filter((t) => /Raised beds/.test(t)).length === 1, 'the title is not said twice', texts)
say(!texts.some((t) => /tags|garden\]/.test(t)), 'front matter is not read', texts)
say(
  texts[1] === 'The beds are raised, see the plan and docs.example.org.',
  'a paragraph: bold plain, a wikilink by its label, a link by its label, an address by its site',
  texts[1]
)
say(JSON.stringify(segs[1].at) === JSON.stringify({ block: { from: 5, to: 5 } }), 'a block knows its source lines', segs[1].at)
say(texts[2] === 'Plan.', 'a heading ends in a stop', texts[2])
say(texts[3] === 'check index.ts and soil test.', 'a path in backticks by its last part; a note path by its name', texts[3])
say(texts[4] === '1. first.' && texts[5] === '2. second.', 'a numbered list says its numbers', texts.slice(4, 6))
say(!texts.some((t) => /npm|never-read/.test(t)), 'a code block is not read', texts)
say(texts.includes('Bed, Crop. North, Kale.'), 'a table, row by row', texts)
say(
  texts.includes('After the photo, these words stay. next.'),
  'no image, no comment, no HTML comment; an arrow after a stop adds no pause of its own',
  texts
)
say(sp.tidy('Plan → build · ship') === 'Plan, build, ship', 'an arrow and a dot are pauses', sp.tidy('Plan → build · ship'))
say(sp.tidy('Yes <https://cal.example.com/x?y=1>') === 'Yes cal.example.com', 'markdown’s own <link>: its site', sp.tidy('Yes <https://cal.example.com/x?y=1>'))
say(texts[texts.length - 1] === 'A quote, read.', 'a quote is read; a rule is not', texts[texts.length - 1])
say(segs.every((s) => s.lang === 'en'), 'an English note is read in English, whatever the app speaks', segs.map((s) => s.lang))

// A note that does not open on a `# ` line: the head's title is said first.
const untitled = sp.noteSegments('Just words, and no heading of their own here at all.', { title: 'From the file name', lang: 'en' })
say(untitled[0].text === 'From the file name.' && untitled[0].at === null, 'no `# ` line: the head’s title, first', untitled[0])
say(untitled[1]?.text === 'Just words, and no heading of their own here at all.', 'then the words', untitled[1])
// A fold: its summary, then what it holds, by the note's own lines.
const fold = sp.noteSegments('# T\n\n<details><summary>More</summary>\n\nInside the fold.\n\n</details>\n', { lang: 'en' })
say(fold.map((s) => s.text).join(' | ') === 'T. | More. | Inside the fold.', 'a fold: its summary, then its body', fold.map((s) => s.text))
say(JSON.stringify(fold[2]?.at) === JSON.stringify({ block: { from: 4, to: 4 } }), 'a block inside a fold knows the note’s line', fold[2]?.at)

// A selection: the words as they are, with no place.
const picked = sp.selectionSegments('Die **ausgewählten** Wörter, und nur die.', 'en')
say(picked.length === 1 && picked[0].text === 'Die ausgewählten Wörter, und nur die.' && picked[0].at === null, 'a selection, as it is', picked)
say(picked[0].lang === 'de', 'a German selection in German', picked[0].lang)

/* ---------- a thread ---------- */

const thread = [
  { role: 'you', text: 'Kannst du mir bitte bei der Notiz helfen?\n\n```\nnicht vorlesen\n```\n\nUnd noch etwas, bitte.', blocks: [] },
  {
    role: 'claude',
    text: 'Ja, gerne. Das ist die erste Antwort.',
    blocks: [
      { kind: 'tool', id: 't1', name: 'Read', cmd: 'notes/a.md', out: '', children: [] },
      { kind: 'text', text: '## Danach\n\nUnd das kommt nach dem Werkzeug.' },
      { kind: 'code', id: 'c1', name: 'x', cmd: 'echo', out: 'secret output' }
    ]
  },
  { role: 'you', text: 'ok', blocks: [] },
  { role: 'claude', text: 'Here is the answer in English, and it is a whole sentence for the voice.', blocks: [] }
]
const all = sp.threadSegments(thread, 0, 'en')
const at = (i) => all[i]?.at
say(all[0]?.text === 'Du hast geschrieben: Kannst du mir bitte bei der Notiz helfen?', 'your first turn, named', all[0]?.text)
say(JSON.stringify(at(0)) === JSON.stringify({ msg: 0, you: { start: 0, end: 41 } }), 'your paragraph by its characters', at(0))
say(!all.some((s) => /nicht vorlesen/.test(s.text)), 'a fenced block in your turn is not read', all.map((s) => s.text))
say(all[1]?.text === 'Und noch etwas, bitte.', 'your next paragraph, after the fence', all[1]?.text)
say(
  thread[0].text.slice(at(1).you.start, at(1).you.end) === 'Und noch etwas, bitte.',
  'its characters are its own',
  at(1)
)
say(all[2]?.text === 'Claude: Ja, gerne. Das ist die erste Antwort.', 'Claude’s turn, named after yours', all[2]?.text)
say(JSON.stringify(at(2)) === JSON.stringify({ msg: 1, piece: 0, block: { from: 0, to: 0 } }), 'its leading prose is piece 0', at(2))
say(all[3]?.text === 'Danach.' && JSON.stringify(at(3)) === JSON.stringify({ msg: 1, piece: 2, block: { from: 0, to: 0 } }), 'prose after a tool is its block’s piece', [all[3], at(3)])
say(all[4]?.text === 'Und das kommt nach dem Werkzeug.', 'and its next block', all[4]?.text)
say(!all.some((s) => /notes\/a\.md|secret output|Read/.test(s.text)), 'tool calls and their output are not read', all.map((s) => s.text))
say(all[5]?.text === 'Du hast geschrieben: ok.' && all[5]?.lang === 'de', 'a line too short to tell keeps the language before it', all[5])
say(all[6]?.text.startsWith('Claude: Here is the answer') && all[6]?.lang === 'en', 'and a turn in English is English', all[6])

const fromReply = sp.threadSegments(thread, 3, 'de')
say(fromReply[0]?.text === 'Here is the answer in English, and it is a whole sentence for the voice.', 'starting at Claude’s turn: not named', fromReply[0]?.text)
say(sp.lastReply(thread) === 3 && sp.lastReply([{ role: 'you' }]) === -1, 'the latest reply, found')

/* ---------- the language ---------- */

say(sp.guessLang('Das ist eine Notiz, und wir lesen sie vor.') === 'de', 'German')
say(sp.guessLang('This is a note, and we read it out.') === 'en', 'English')
say(sp.guessLang('Schöne Grüße') === null || sp.guessLang('Schöne Grüße') === 'de', 'umlauts lean German')
say(sp.guessLang('ok') === null && sp.guessLang('') === null, 'too short to tell')

// A German thread must not change accent halfway (Simon, 28 Nov): a German
// reply about code, with English in its code, its paths and a few terms, is
// German from its first paragraph to its last.
const codeReply = [
  'Ich habe mir den Reader angesehen. Das Problem ist, dass die Sprache für die ganze Nachricht geraten wird.',
  '',
  '```ts',
  'if (this.lang === "en") return the voice for the reader and it is not what you want',
  'for (const s of segments) { if (s.at) this.speak(s) }',
  '// the voice is picked by the language of the whole message, and that is the bug',
  '// when the message has more English in its code than German in its words, it is read in English',
  'const voice = pickVoice(voices, this.lang) // this is what you hear, with the wrong accent',
  '```',
  '',
  'Und das sagt der Check dazu:',
  '',
  '```',
  'FAIL the German thread is read in English — got "en" for all of it, and it should not be',
  'it was there before the fix, and it is gone with it',
  '```',
  '',
  'In `src/shared/speech.ts` steht die Funktion, die das macht: see https://example.com/the/docs/for/it.',
  '',
  '- Fix the bug in `guessLang` und dann noch einmal testen.',
  '- Danach ist das wieder gut.',
  '',
  'Kurz gesagt: the reader works again.'
].join('\n')
const deThread = [
  { role: 'you', text: 'Kannst du dir bitte das Vorlesen anschauen? Es wechselt mitten im Thread die Sprache.', blocks: [] },
  { role: 'claude', text: codeReply, blocks: [] },
  { role: 'you', text: 'ok', blocks: [] },
  { role: 'claude', text: 'Gut, dann machen wir das so.', blocks: [] }
]
const deSaid = sp.threadSegments(deThread, 0, 'en')
say(deSaid.length >= 5 && deSaid.every((x) => x.lang === 'de'), 'a German thread about code is German throughout, in an English Lanes', deSaid.map((x) => `${x.lang} ${x.text.slice(0, 40)}`))
say(sp.threadSegments(deThread, 1, 'en').every((x) => x.lang === 'de'), 'and from its reply on', sp.threadSegments(deThread, 1, 'en').map((x) => x.lang))
say(sp.threadSegments(deThread, 3, 'en')[0]?.lang === 'de', 'a short German line, started on, is German by its thread')
say(sp.guessLang(codeReply) === 'de', 'code does not count toward a language')
// Read while it is still being written: the paragraphs already said, and the
// ones that come after the code, are German alike.
const half = codeReply.slice(0, codeReply.indexOf('In `src'))
const early = sp.threadSegments([deThread[0], { role: 'claude', text: half, blocks: [] }], 1, 'en')
const later = sp.threadSegments(deThread.slice(0, 2), 1, 'en')
say(early.every((x) => x.lang === 'de') && later.every((x) => x.lang === 'de'), 'a reply still coming stays German as its code arrives', later.map((x) => x.lang))
say(sp.wordsOnly('a `if the` b\n```\nthe the\n```\nc https://x.org/the/a d src/the/a.ts e [x](the/a)').match(/\bthe\b/) === null, 'code, addresses and paths are not words', sp.wordsOnly('a `if the` b https://x.org/the/a d src/the/a.ts'))
// A quotation in the other language is read in it; a German paragraph with a
// few English words is not.
const quoted = sp.threadSegments(
  [
    {
      role: 'claude',
      text: 'Hier ist die Stelle aus der Doku, die ich meine:\n\n> The voice is picked by the language of the note, and it is not changed while it reads.\n\nDas heißt, wir müssen das pro Absatz entscheiden.',
      blocks: []
    }
  ],
  0,
  'de'
)
say(quoted.map((x) => x.lang).join() === 'de,en,de', 'a quoted English passage in a German reply is read in English, and German again after', quoted.map((x) => x.lang))
say(sp.langOf('Ich habe den Bug im Reader gefixt, the reader now works.', 'de') === 'de', 'a German line with English terms stays German')
say(sp.langOf('This is the part that matters for the reader, and it is not done yet.', 'de') === 'en', 'a plainly English line in German leaves it')
say(sp.langOf('Das ist der Teil, der für den Leser zählt, und er ist noch nicht fertig.', 'en') === 'de', 'and the other way round')
say(sp.guessLang('I was there, so it will also be an answer.') === 'en' || sp.guessLang('I was there, so it will also be an answer.') === null, 'words both languages use count for neither')
// A note the same way: German throughout, an English quote in English.
const deNote = sp.noteSegments('# Plan\n\nDas ist der Plan für die Woche, und wir fangen heute an.\n\n```\nthe code is not read and it is not counted\n```\n\nDer Rest kommt morgen, the rest of it.\n', { lang: 'en' })
say(deNote.every((x) => x.lang === 'de'), 'a German note with code is German throughout, in an English Lanes', deNote.map((x) => `${x.lang} ${x.text}`))

/* ---------- the voice ---------- */

const V = (name, lang, extra = {}) => ({ name, lang, voiceURI: `uri:${name}`, localService: true, default: false, ...extra })
const voices = [
  V('Albert', 'en-US'),
  V('Samantha', 'en-US', { default: true }),
  V('Daniel', 'en-GB'),
  V('Grandma (German (Germany))', 'de-DE'),
  V('Anna', 'de-DE'),
  V('Anna (Premium)', 'de-DE'),
  V('Google Deutsch', 'de-DE', { localService: false }),
  V('Zarvox', 'en-US')
]
say(sp.pickVoice(voices, 'de')?.name === 'Anna (Premium)', 'the best German voice', sp.pickVoice(voices, 'de')?.name)
say(sp.pickVoice(voices, 'en')?.name === 'Samantha', 'the best English voice: the Mac’s own default', sp.pickVoice(voices, 'en')?.name)
say(sp.pickVoice(voices, 'en', null, ['en-GB'])?.name === 'Samantha', 'the default outranks a region')
say(sp.pickVoice(voices, 'de', 'uri:Grandma (German (Germany))')?.name.startsWith('Grandma'), 'a voice picked is the voice used')
say(sp.pickVoice(voices, 'de', 'uri:Google Deutsch')?.name === 'Anna (Premium)', 'a voice that speaks through a server is never used, even picked')
say(sp.pickVoice(voices, 'de', 'uri:gone')?.name === 'Anna (Premium)', 'a voice picked and since removed: the best one')
say(sp.pickVoice([V('Zarvox', 'en-US')], 'en') === null, 'never a joke voice, unasked')
say(sp.pickVoice([], 'de') === null, 'no voices: none, and the words go out tagged with their language')
const offered = sp.voicesFor(voices, 'de').map((v) => v.name)
say(!offered.includes('Google Deutsch') && offered[0] === 'Anna (Premium)', 'the German voices offered: local, best first', offered)
say(sp.voicesFor(voices, 'en').at(-1)?.name === 'Albert' || sp.voicesFor(voices, 'en').at(-1)?.name === 'Zarvox', 'joke voices last', sp.voicesFor(voices, 'en').map((v) => v.name))

// A Mac as it comes, as one was found on 26 November 2026: the smallest
// Samantha and Anna, Daniel, the old voices, the joke ones. That is why it
// sounded thin, and Settings says so, for both languages.
const shipped = [
  V('Samantha', 'en-US', { default: true }),
  V('Daniel', 'en-GB'),
  V('Karen', 'en-AU'),
  V('Moira', 'en-IE'),
  V('Eddy (English (US))', 'en-US'),
  V('Flo (English (UK))', 'en-GB'),
  V('Fred', 'en-US'),
  V('Zarvox', 'en-US'),
  V('Anna', 'de-DE'),
  V('Eddy (German (Germany))', 'de-DE'),
  V('Grandma (German (Germany))', 'de-DE')
]
say(sp.pickVoice(shipped, 'en')?.name === 'Samantha' && sp.pickVoice(shipped, 'de')?.name === 'Anna', 'a Mac as it comes: Samantha and Anna')
say(sp.onlyBasic(shipped, 'en') && sp.onlyBasic(shipped, 'de'), 'and both only basic, so Settings says where the better ones are')
say(sp.voiceTier(V('Samantha', 'en-US')) === 'basic' && sp.voiceTier(V('Eddy (English (US))', 'en-US')) === 'basic', 'the small voices are basic')
// A voice downloaded, whatever the Mac calls it: it reads, not the default.
const withAva = [...shipped, V('Ava (Premium)', 'en-US')]
say(sp.pickVoice(withAva, 'en')?.name === 'Ava (Premium)' && !sp.onlyBasic(withAva, 'en') && sp.onlyBasic(withAva, 'de'), 'Ava (Premium) downloaded: she reads English, German still says it is thin')
say(sp.pickVoice([...shipped, V('Zoe', 'en-US')], 'en')?.name === 'Zoe', 'a voice no Mac ships with, named without its size, still beats the default')
say(sp.pickVoice([...shipped, V('Petra', 'de-DE')], 'de')?.name === 'Petra' && !sp.onlyBasic([...shipped, V('Petra', 'de-DE')], 'de'), 'Petra downloaded reads German')
say(sp.pickVoice([...shipped, V('Anna (Erweitert)', 'de-DE')], 'de')?.name === 'Anna (Erweitert)', 'the German Mac’s word for a larger voice counts too')
say(sp.pickVoice([...shipped, V('Samantha (Enhanced)', 'en-US', { default: true }), V('Ava (Premium)', 'en-US')], 'en')?.name === 'Ava (Premium)', 'Premium over an Enhanced default')
say(sp.voiceTier(V('Ava (Premium)', 'en-US')) === 'premium' && sp.voiceTier(V('Samantha (Enhanced)', 'en-US')) === 'enhanced' && sp.voiceTier(V('Zoe', 'en-US')) === 'downloaded', 'the sizes, by name')
say(sp.onlyBasic([], 'en'), 'no voice at all is no better')
say(sp.WORTH_DOWNLOADING.en.includes('Ava') && sp.WORTH_DOWNLOADING.de.includes('Petra'), 'Settings names voices worth downloading')

/* ---------- the speed ---------- */

say(sp.speedOf(1.4) === 1.4 && sp.speedOf(3) === 1 && sp.speedOf('fast') === 1 && sp.speedOf(undefined) === 1, 'a speed read from the state file')
say(sp.speedLabel(1.2, 'de') === '1,2×' && sp.speedLabel(1.2, 'en') === '1.2×', 'speed, written in each language')

console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
