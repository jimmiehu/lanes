// WHICH LINES SHOW A FILE, AND HOW THE FILE IS NAMED — src/shared/media.ts.
//
// A note shows a picture, a sound, a film or a document for a line of its own
// that embeds one, written either way: `![[photo.jpg]]` (the phone's, and
// Obsidian's) or `![words](path)` (markdown's). Held here, where READ and
// WRITE both read it from (parseNote in shared/doc.ts, the editor's
// `mediaLine`):
//
// - what each extension is drawn as — and that `![[Plan 2.0]]` and
//   `![[Minutes 12.11]]` are notes, never files;
// - `|300` is a width, `|words` the picture's words; `![[note]]` and
//   `![[note#Heading]]` are left to be drawn as the note;
// - a markdown image's path: `%20`, `<…>`, a title after it, parentheses inside
//   it, a `?query` and a `#fragment` dropped; an address on the web kept as
//   written and marked as the web's;
// - only on a line of its own: a picture inside words stays words and a link,
//   in READ's parse too, and a fence's line is code;
// - the `lanes-media:` address round-trips a name with a space, a `#` and a
//   `?` in it, and names nothing for any other address;
// - the `Range` a film is read in: first/last, open-ended, the last n bytes,
//   past the end (416), none or nonsense (the whole file).
//
//   node --experimental-strip-types checks/media.mjs
import {
  embedKind,
  imageLine,
  mediaLine,
  mediaRelOfUrl,
  mediaUrl,
  pathOfSrc,
  rangeOf,
  wikiMedia
} from '../src/shared/media.ts'
import { mediaKind } from '../src/shared/artifacts.ts'
import { parseNote } from '../src/shared/doc.ts'

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  const same = JSON.stringify(got) === JSON.stringify(want)
  if (same) pass += 1
  else {
    fail += 1
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`)
  }
}

/* ---------- kinds ---------- */
for (const [p, k] of [
  ['a/2026-12-09 19.00.15 photo.jpg', 'image'],
  ['x.JPEG', 'image'],
  ['x.heic', 'image'],
  ['x.svg', 'image'],
  ['voice.m4a', 'audio'],
  ['x.mp3', 'audio'],
  ['clip.mov', 'video'],
  ['clip.MP4', 'video'],
  ['clip.webm', 'video'],
  ['report.pdf', 'file'],
  ['deck.pptx', 'file'],
  ['Plan 2.0', null],
  ['Minutes 12.11', null],
  ['note', null],
  ['note.md', null],
  ['page.html', null],
  ['.jpg', null]
]) {
  ok(`embedKind ${p}`, embedKind(p), k)
}
ok('mediaKind keeps a document out', mediaKind('report.pdf'), null)
ok('mediaKind knows a film', mediaKind('clip.mov'), 'video')

/* ---------- ![[…]] ---------- */
ok('wiki photo', wikiMedia('2026-12-09 19.00.15 photo.jpg'), { target: '2026-12-09 19.00.15 photo.jpg', alt: '', width: null, web: false })
ok('wiki width', wikiMedia('diagram.png|240'), { target: 'diagram.png', alt: '', width: 240, web: false })
ok('wiki width x height', wikiMedia('diagram.png|240x100'), { target: 'diagram.png', alt: '', width: 240, web: false })
ok('wiki words', wikiMedia('diagram.png|the plan'), { target: 'diagram.png', alt: 'the plan', width: null, web: false })
ok('wiki note is no file', wikiMedia('Some note'), null)
ok('wiki note with alias is no file', wikiMedia('Plan 2.0|the plan'), null)

/* ---------- ![…](…) ---------- */
ok('md relative', imageLine('![A diagram](../assets/diagram.png)'), { target: '../assets/diagram.png', alt: 'A diagram', width: null, web: false })
ok('md %20', imageLine('![](attachments/my%20photo.jpg)')?.target, 'attachments/my photo.jpg')
ok('md <…>', imageLine('![](<attachments/my photo.jpg>)')?.target, 'attachments/my photo.jpg')
ok('md title', imageLine('![x](a/b.webp "THE TITLE")')?.target, 'a/b.webp')
ok('md parentheses', imageLine('![x](img/plan(1).png)')?.target, 'img/plan(1).png')
ok('md query and fragment', pathOfSrc('a/b.png?w=300#top'), 'a/b.png')
ok('md web', imageLine('![cover](https://example.com/c.png)'), { target: 'https://example.com/c.png', alt: 'cover', width: null, web: true })
ok('md web keeps its query', imageLine('![](https://example.com/c.png?w=3)')?.target, 'https://example.com/c.png?w=3')
ok('md indented', Boolean(imageLine('   ![x](a.png)  ')), true)
ok('md inside words', imageLine('see ![x](a.png) here'), null)
ok('mediaLine either way', [mediaLine('![[a.png]]')?.target, mediaLine('![b](b.png)')?.target, mediaLine('![[note]]'), mediaLine('words')], ['a.png', 'b.png', null, null])

/* ---------- READ's parse ---------- */
const md = [
  '# T',
  '',
  '- one',
  '- two',
  '![[photo.jpg]]',
  '![a](assets/a.png)',
  'see ![x](a.png) here',
  '```',
  '![b](b.png)',
  '```'
].join('\n')
const blocks = parseNote(md, { breaks: true })
ok(
  'READ: the picture under a list is its own block, both ways; inside words and in a fence it is not',
  blocks.map((b) => b.kind),
  ['heading', 'item', 'item', 'embed', 'image', 'para', 'code']
)
ok('READ: the image block', blocks.find((b) => b.kind === 'image'), { kind: 'image', src: 'assets/a.png', alt: 'a', span: { from: 5, to: 5 } })

/* ---------- the address ---------- */
const odd = 'journal/attachments/a #1 ?.jpg'
ok('mediaUrl round-trips', mediaRelOfUrl(mediaUrl(odd, 1733770000123.4)), odd)
ok('mediaUrl carries the time', mediaUrl('a.png', 1733770000123.4), 'lanes-media://vault/a.png?v=1733770000123')
ok('no other scheme', mediaRelOfUrl('lanes-artifact://vault/a.png'), null)
ok('no other host', mediaRelOfUrl('lanes-media://elsewhere/a.png'), null)

/* ---------- ranges ---------- */
ok('range first..last', rangeOf('bytes=0-99', 1000), { start: 0, end: 99 })
ok('range open end', rangeOf('bytes=500-', 1000), { start: 500, end: 999 })
ok('range past the end is cut', rangeOf('bytes=900-5000', 1000), { start: 900, end: 999 })
ok('range last n', rangeOf('bytes=-100', 1000), { start: 900, end: 999 })
ok('range beyond', rangeOf('bytes=1000-', 1000), 'bad')
ok('range none', rangeOf(null, 1000), null)
ok('range nonsense', rangeOf('items=0-1', 1000), null)

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
