// THE PHONE LINK — what the phone may say, and what the link does with it.
//
// Settings → iPhone starts the link (link/lanes-link.mjs) and main answers
// what it relays (src/main/link.ts). This holds both halves that can be held
// without the app:
//
//  - THE PURE HALF (src/shared/link.ts): which addresses are the tailnet's,
//    the pairing link there and back, what a send, a new thread, an answer,
//    a line to say and a voice note may carry, a thread's events as the phone
//    hears them, and what an on-the-go thread is told.
//  - THE PROGRAM, run as main runs it, with this check as main: it listens on
//    the loopback (as only a check may ask), refuses a request with no key or
//    the wrong key before anything reaches main, relays the right one as one
//    line of JSON and answers with main's answer, refuses a body too big or
//    not JSON, streams an event to a phone listening, cuts the old phone off
//    when a new one is paired, stops listening to anyone after thirty
//    refusals in a minute, and goes when main does.
//
//   node --experimental-strip-types checks/link.mjs
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { createServer } from 'node:net'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const L = await import(join(here, '..', 'src/shared/link.ts'))
const P = await import(join(here, '..', 'link/lanes-link.mjs'))

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

/* ---------- where it listens ---------- */

ok('100.64.0.1 and 100.127.255.254 are the tailnet’s', L.isTailnetAddress('100.64.0.1') && L.isTailnetAddress('100.127.255.254'))
ok('100.63.x, 100.128.x, 10.x, 192.168.x and junk are not',
  !L.isTailnetAddress('100.63.255.255') && !L.isTailnetAddress('100.128.0.1') && !L.isTailnetAddress('10.0.0.1') &&
  !L.isTailnetAddress('192.168.1.10') && !L.isTailnetAddress('100.64.0.256') && !L.isTailnetAddress('fd7a:115c::1') && !L.isTailnetAddress('100.64.0'))
const IFACES = [
  [{ en0: [{ address: '192.168.1.4', family: 'IPv4', internal: false }], utun4: [{ address: '100.101.102.103', family: 'IPv4', internal: false }] }, '100.101.102.103'],
  [{ lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }], en0: [{ address: '192.168.1.4', family: 4, internal: false }] }, null],
  [{ utun4: [{ address: 'fd7a:115c:a1e0::1', family: 'IPv6', internal: false }, { address: '100.80.1.2', family: 4, internal: false }] }, '100.80.1.2'],
  [{ weird: [{ address: '100.64.1.1', family: 'IPv4', internal: true }] }, null]
]
for (const [ifaces, want] of IFACES) {
  ok(`the tailnet address of ${JSON.stringify(Object.keys(ifaces))} is ${want}`, L.tailnetAddress(ifaces) === want, String(L.tailnetAddress(ifaces)))
  ok(`and the link program finds the same (${want})`, P.tailnet(ifaces) === want, String(P.tailnet(ifaces)))
}

/* ---------- pairing ---------- */

const token = Buffer.alloc(32, 7).toString('base64url')
ok('a key is 43 base64url characters', L.isToken(token) && !L.isToken(token.slice(1)) && !L.isToken(token.slice(0, 42) + '+'))
const link = L.pairingLink({ host: '100.101.102.103', port: 7861, token, name: 'simons-mbp' })
const back = L.readPairingLink(link)
ok('the pairing link reads back as it was', back && back.host === '100.101.102.103' && back.port === 7861 && back.token === token && back.name === 'simons-mbp', link)
ok('a pairing link with no key, a bad port or another scheme is no pairing',
  L.readPairingLink(link.replace(/t=[^&]+/, 't=short')) === null &&
  L.readPairingLink(link.replace('p=7861', 'p=80')) === null &&
  L.readPairingLink(link.replace('lanes://', 'https://')) === null &&
  L.readPairingLink(link.replace(/h=[^&]+/, 'h=a%20b')) === null)

/* ---------- what the phone may ask ---------- */

ok('a send carries words, and is on the go unless it says not', JSON.stringify(L.readSend({ text: '  hi  ' })) === '{"text":"hi","onTheGo":true,"id":null,"files":[]}' && L.readSend({ text: 'x', onTheGo: false }).onTheGo === false)
ok('a send names its photos and files by vault path, inside the vault, once each, ten at most',
  JSON.stringify(L.readSend({ text: 'x', files: ['in/attachments/a.jpg', '/in/attachments/b.pdf', 'in/attachments/a.jpg'] }).files) === '["in/attachments/a.jpg","in/attachments/b.pdf"]' &&
  L.readSend({ text: 'x', files: ['../etc/passwd', '.lanes/x.png', 'a/../b.jpg', 7, null, 'a\\b.jpg'] }).files.length === 0 &&
  L.readSend({ text: 'x', files: 'a.jpg' }).files.length === 0 &&
  L.readSend({ text: 'x', files: Array.from({ length: 14 }, (_, i) => `a/${i}.jpg`) }).files.length === L.PHONE_FILES_MAX)
ok('a PDF from the phone is kept under the name it came with',
  L.readAttach({ type: 'application/pdf', data: Buffer.from('%PDF-1.7').toString('base64'), name: 'Invoice March.pdf' })?.name === 'Invoice March.pdf' &&
  L.attachName('Invoice March.pdf', 'application/pdf') === 'Invoice March.pdf' && L.attachName('Invoice.jpg', 'application/pdf') === null &&
  /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2} file\.pdf$/.test(L.attachmentName(L.ATTACH_TYPES['application/pdf'].kind, Date.now(), 'pdf')))
ok('a photo goes to Claude as a picture only as one of the four the model takes',
  L.INLINE_IMAGE_TYPES.jpg === 'image/jpeg' && L.INLINE_IMAGE_TYPES.png === 'image/png' && L.INLINE_IMAGE_TYPES.pdf === undefined && L.INLINE_IMAGE_TYPES.heic === undefined)
ok('a send with no words, too many or none at all is refused', L.readSend({ text: '   ' }) === null && L.readSend({ text: 'x'.repeat(L.MAX_WORDS + 1) }) === null && L.readSend(null) === null && L.readSend({ text: 7 }) === null)
ok('a new thread names a lane by id, or none', L.readStart({ text: 'x', lane: 'garden' }).lane === 'garden' && L.readStart({ text: 'x', lane: '../etc' }).lane === null)
ok('an answer is an id and a yes or a no, and nothing looser', L.readAnswer({ id: 'r1', yes: true })?.yes === true && L.readAnswer({ id: 'r1', yes: 'yes' }) === null && L.readAnswer({ yes: true }) === null)
ok('a line to say is short words in English or German', L.readSay({ text: 'Hallo', lang: 'de' })?.lang === 'de' && L.readSay({ text: 'x', lang: 'fr' })?.lang === 'en' && L.readSay({ text: 'x'.repeat(5001) }) === null)
ok('a voice note keeps its time, or takes now', L.readVoiceNote({ text: 'x', at: 1000 }).at === 1000 && L.readVoiceNote({ text: 'x', at: -1 }).at > 1000)
ok('a voice note is named by its minute', /^Voice note \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/.test(L.voiceNoteName(Date.now())))
ok('a new note needs a title or words, and keeps to the vault', L.readNewNote({ title: 'x' })?.folder === null && L.readNewNote({ text: 'y', folder: '.' })?.folder === '.' && L.readNewNote({ title: ' ', text: '' }) === null && L.readNewNote({ title: 'x', folder: '../etc' }) === null && L.readNewNote({ title: 'x', folder: '.lanes' }) === null && L.readNewNote({ title: 'x', folder: 'Projects/Lanes' })?.folder === 'Projects/Lanes')
{
  const typed = L.newNoteParts({ title: 'Shopping / errands', text: 'milk', at: Date.now() })
  const first = L.newNoteParts({ title: '', text: 'Call Anna\nabout the flat', at: Date.now() })
  const long = L.newNoteParts({ title: '', text: 'x'.repeat(200), at: Date.now() })
  ok('a new note is named by its title, a slash made harmless', typed.name === 'Shopping - errands' && typed.body === '# Shopping - errands\n\nmilk\n')
  ok('with no title, a short first line names it and the rest is its body', first.name === 'Call Anna' && first.body === '# Call Anna\n\nabout the flat\n')
  ok('a long first line stays in the body, the note named by its minute', /^Note \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/.test(long.name) && long.body.endsWith('x'.repeat(200) + '\n'))
}

{
  const meta = L.readNoteMeta({ stamp: 'Sat, 6 Dec 2026, 09:58 · Kreuzberg, Berlin', place: 'Kreuzberg, Berlin', lat: 52.49861, lon: 13.40303, tags: ['phone', '#jot', 'bad tag', 'a'.repeat(41), 'phone'], phone: true })
  ok('a phone note says when, where and its tags, and nothing looser',
    meta && meta.lat === 52.499 && meta.lon === 13.403 && JSON.stringify(meta.tags) === '["phone","jot"]' && meta.phone === true &&
    L.readNoteMeta({ lat: 52.5 }).lat === null && L.readNoteMeta({ stamp: 'a\nb' }).stamp === 'a b' && L.readNoteMeta({ stamp: 'x'.repeat(201) }).stamp === null &&
    L.readNoteMeta('no') === null && L.readNoteMeta([1]) === null)
  const at = new Date(2026, 11, 6, 9, 58).getTime()
  const head = L.noteHead(meta, at)
  ok('its header: created, from the iPhone, the place, the spot and the tags',
    head === '---\ncreated: 2026-12-06T09:58\nsource: iPhone\nplace: Kreuzberg, Berlin\nlocation: [52.499, 13.403]\ntags: [phone, jot]\n---\n', head)
  ok('a place YAML would misread is quoted; nothing to say, no header',
    L.noteHead({ ...meta, place: 'No', tags: [] }, at).includes('place: "No"') && L.noteHead({ ...meta, place: 'Café: 2nd floor' }, at).includes('place: "Café: 2nd floor"') &&
    L.noteHead({ stamp: 'x', place: null, lat: null, lon: null, tags: [], phone: false }, at) === '')
  ok('Lanes knows a phone note by its header, and only by its header',
    L.fromPhone(head + '# x\n') && L.fromPhone('---\nsource: "iphone"\r\n---\nx') && L.fromPhone("---\ntags: [a]\nsource: 'iPhone'\n---\n") &&
    !L.fromPhone('# x\n\nsource: iPhone\n') && !L.fromPhone('---\nsource: iPhone notes\n---\n') && !L.fromPhone('---\nsource: iPhone\n') &&
    !L.fromPhone(L.noteHead({ ...meta, phone: false }, at)))
  const parts = L.newNoteParts({ title: '', text: 'Call Anna\nabout the flat', at, meta })
  ok('a phone note: header, title, the stamp under it in italics, then the words',
    parts.name === 'Call Anna' && parts.body === head + '# Call Anna\n\n*Sat, 6 Dec 2026, 09:58 · Kreuzberg, Berlin*\n\nabout the flat\n' && parts.named('Call Anna 2').startsWith(head + '# Call Anna 2\n\n*Sat'), parts.body)
  ok('a new note may carry the phone\'s own id for it, and its meta',
    L.readNewNote({ text: 'x', id: '0F8A2C4E-1B2D-4C3A-9E8F-1234567890AB', meta: { phone: true } }).id === '0F8A2C4E-1B2D-4C3A-9E8F-1234567890AB' &&
    L.readNewNote({ text: 'x', id: '../x' }).id === null && L.readNewNote({ text: 'x' }).meta === null && L.readNewNote({ text: 'x', meta: { phone: true } }).meta.phone === true)
  ok('a voice note from the phone may carry its meta too, into its header',
    L.readVoiceNote({ text: 'x', meta: { phone: true, tags: ['phone'] } }).meta.tags[0] === 'phone' &&
    L.voiceNoteBody('Voice note', 'hi', meta, at) === head + '# Voice note\n\nhi\n' && L.voiceNoteBody('V', 'hi') === '# V\n\nhi\n')
}

ok('a note written back needs its path, its words and the version it was read at',
  L.readNoteEdit({ path: 'Inbox/x.md', body: '# x\n', base: 1733400000000.5 })?.base === 1733400000000.5 &&
  L.readNoteEdit({ path: 'Inbox/x.md', body: '# x\n' }) === null &&
  L.readNoteEdit({ path: 'Inbox/x.html', body: '', base: 1 }) === null &&
  L.readNoteEdit({ path: '../x.md', body: '', base: 1 }) === null &&
  L.readNoteEdit({ path: '.lanes/x.md', body: '', base: 1 }) === null &&
  L.readNoteEdit({ path: 'x.md', body: 'y'.repeat(L.NOTE_EDIT_MAX + 1), base: 1 }) === null &&
  L.readNoteEdit({ path: 'x.md', body: '', base: 1 })?.body === '')
{
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')
  ok('a photo or a recording: a type it may be, base64, beside a note or for a folder',
    L.readAttach({ type: 'image/jpeg', data: jpg, note: 'Inbox/x.md' })?.note === 'Inbox/x.md' &&
    L.readAttach({ type: 'audio/mp4', data: jpg, folder: '.' })?.folder === '.' &&
    L.readAttach({ type: 'audio/mp4', data: jpg })?.folder === null &&
    L.readAttach({ type: 'text/html', data: jpg }) === null &&
    L.readAttach({ type: 'image/jpeg', data: 'not base64!' }) === null &&
    L.readAttach({ type: 'image/jpeg', data: jpg, note: 'Inbox/x.png' }) === null &&
    L.readAttach({ type: 'image/jpeg', data: jpg, folder: '../etc' }) === null &&
    L.readAttach({ type: 'image/jpeg', data: 'A'.repeat(Math.ceil(L.ATTACH_MAX / 3) * 4 + 4) }) === null)
  ok('a photo is named by its second', /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2} photo\.jpg$/.test(L.attachmentName('photo', Date.now(), 'jpg')))
  ok('a photo kept on the phone while the Mac was away keeps the name its note embeds, and its id',
    L.readAttach({ type: 'image/jpeg', data: jpg, name: '2026-12-07 17.01.22 photo.jpg', id: '0F8A2C4E-1B2D-4C3A' })?.name === '2026-12-07 17.01.22 photo.jpg' &&
    L.readAttach({ type: 'image/jpeg', data: jpg, name: '2026-12-07 17.01.22 photo.jpg', id: '0F8A2C4E-1B2D-4C3A' })?.id === '0F8A2C4E-1B2D-4C3A' &&
    L.readAttach({ type: 'image/jpeg', data: jpg })?.name === null && L.readAttach({ type: 'image/jpeg', data: jpg })?.id === null)
  ok('a name from the phone is one plain name with its type\'s extension, or none',
    L.attachName('x.m4a', 'audio/mp4') === 'x.m4a' && L.attachName('x.JPG', 'image/jpeg') === 'x.JPG' &&
    L.attachName('x.jpg', 'audio/mp4') === null && L.attachName('../x.jpg', 'image/jpeg') === null &&
    L.attachName('a/b.jpg', 'image/jpeg') === null && L.attachName('.x.jpg', 'image/jpeg') === null &&
    L.attachName('a]].jpg', 'image/jpeg') === null && L.attachName('a|b.jpg', 'image/jpeg') === null &&
    L.attachName('y'.repeat(130) + '.jpg', 'image/jpeg') === null && L.attachName(3, 'image/jpeg') === null)
}

ok('what the phone keeps while the Mac is away carries its own id, so a retry is done once',
  L.readSend({ text: 'hi', id: 'a1b2c3d4-0000' })?.id === 'a1b2c3d4-0000' && L.readSend({ text: 'hi' })?.id === null &&
  L.readSend({ text: 'hi', id: 'no spaces allowed' })?.id === null && L.readStart({ text: 'hi', id: 'a1b2c3d4-0000' })?.id === 'a1b2c3d4-0000' &&
  L.readVoiceNote({ text: 'hi', id: 'a1b2c3d4-0000' })?.id === 'a1b2c3d4-0000' &&
  L.readNoteEdit({ path: 'x.md', body: '', base: 1, id: 'a1b2c3d4-0000' })?.id === 'a1b2c3d4-0000' &&
  L.readPhoneId('short') === null && L.readPhoneId('x'.repeat(65)) === null)

/* ---------- a meeting, recorded on the phone ---------- */

const MEETING = '0f8a2c4e-1b2d-4c3a-9e8f-1234567890ab'
{
  const piece = Buffer.from('fake m4a').toString('base64')
  ok('a piece of a meeting: its id, its place in line, base64',
    L.readMeetingPart({ id: MEETING, index: 3, data: piece })?.index === 3 &&
    L.readMeetingPart({ id: MEETING.toUpperCase(), index: 0, data: piece }) === null &&
    L.readMeetingPart({ id: '../x', index: 0, data: piece }) === null &&
    L.readMeetingPart({ id: MEETING, index: -1, data: piece }) === null &&
    L.readMeetingPart({ id: MEETING, index: 1.5, data: piece }) === null &&
    L.readMeetingPart({ id: MEETING, index: L.MEETING_PARTS_MAX, data: piece }) === null &&
    L.readMeetingPart({ id: MEETING, index: 0, data: 'not base64!' }) === null &&
    L.readMeetingPart({ id: MEETING, index: 0, data: 'A'.repeat(Math.ceil(L.MEETING_PART_MAX / 3) * 4 + 4) }) === null)
  const sha = 'a'.repeat(64)
  const at = new Date(2026, 11, 7, 17, 40, 12).getTime()
  const base = { id: MEETING, at, seconds: 3125.4, count: 2, sha, type: 'audio/mp4' }
  const m = L.readMeeting({ ...base, marks: [{ at: 724.2, kind: 'mark' }, { at: 1900, kind: 'break' }, { at: -1 }, 'x'], meta: { phone: true, tags: ['phone', 'meeting'], stamp: 'Mon, 7 Dec 2026, 17:40' } })
  ok('a meeting: id, fingerprint, type and pieces it must have; marks kept that make sense',
    m?.count === 2 && m.seconds === 3125 && m.marks.length === 2 && m.marks[0].at === 724 && m.marks[1].kind === 'break' && m.text === null && m.noText === null &&
    L.readMeeting({ ...base, sha: 'xyz' }) === null && L.readMeeting({ ...base, type: 'audio/ogg' }) === null &&
    L.readMeeting({ ...base, count: 0 }) === null && L.readMeeting({ ...base, count: L.MEETING_PARTS_MAX + 1 }) === null &&
    L.readMeeting({ ...base, id: 'x' }) === null && L.readMeeting({ ...base, type: 'audio/wav' })?.type === 'audio/wav')
  ok('its transcript, or why there is none; never both',
    L.readMeeting({ ...base, text: ' hello ' }).text === 'hello' && L.readMeeting({ ...base, text: '  ', noText: 'No words.' }).noText === 'No words.' &&
    L.readMeeting({ ...base, text: 'x', noText: 'y' }).noText === null && L.readMeeting({ ...base, text: 'x'.repeat(L.TRANSCRIPT_MAX + 1) }).text === null &&
    L.meetingWords({ text: null, noText: 'No *words*.' }) === '*No words.*' && L.meetingWords({ text: null, noText: null }) === null)
  ok('a meeting is named by its title, or by when it began',
    L.meetingName({ title: '', at }) === 'Meeting 2026-12-07 17.40' && L.meetingName({ title: '# Board: Q1/Q2', at }) === 'Board- Q1-Q2')
  ok('times as the phone writes them, lengths as people say them',
    L.meetingClock(65) === '1:05' && L.meetingClock(724.9) === '12:04' && L.meetingClock(3729) === '1:02:09' &&
    L.meetingLength(45) === '45 s' && L.meetingLength(3125) === '52 min' && L.meetingLength(3900) === '1 h 05 min')
  const body = L.meetingNoteBody('Meeting 2026-12-07 17.40', m, 'Inbox/attachments/2026-12-07 17.40.12 meeting.m4a')
  ok('its note: header, title, when and how long, the recording, the marks, and where the transcript follows',
    body.startsWith('---\ncreated: 2026-12-07T17:40\nsource: iPhone\ntags: [phone, meeting]\n---\n# Meeting 2026-12-07 17.40\n\n*Mon, 7 Dec 2026, 17:40 · 52 min*\n\n![[Inbox/attachments/2026-12-07 17.40.12 meeting.m4a]]\n') &&
    body.includes('## Marks\n\n- **12:04**\n- **31:40** · recording paused') && body.endsWith(`## Transcript\n\n${L.TRANSCRIPT_WAITING}\n`), body)
  const filled = L.fillTranscript(body.replace(/^---[\s\S]*?---\n/, ''), '**0:00** Hello all.')
  ok('the transcript goes where it said it would follow',
    filled.endsWith('## Transcript\n\n**0:00** Hello all.\n') && !filled.includes(L.TRANSCRIPT_WAITING), filled)
  ok('with that line gone, at the end under its own heading',
    L.fillTranscript('# M\n\nnotes\n\n', 'Hi.') === '# M\n\nnotes\n\n## Transcript\n\nHi.\n')
  ok('a meeting cut off says so; a meeting with its transcript has no line waiting',
    L.meetingNoteBody('M', { ...m, recovered: true }, 'a.m4a').includes('closed while this was recording') &&
    L.meetingNoteBody('M', { ...m, text: 'Hi.' }, 'a.m4a').endsWith('## Transcript\n\nHi.\n'))
  ok('a recording from a meeting is named by its second, as a meeting',
    /^\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2} meeting\.m4a$/.test(L.attachmentName('meeting', Date.now(), L.MEETING_TYPES['audio/mp4'])))
}

/* ---------- what the phone hears ---------- */

const msg = {
  id: 'm1', role: 'claude', text: 'Beds two and four.', meta: null, timestamp: 5,
  blocks: [
    { kind: 'tool', id: 't1', name: 'Read', cmd: 'projects/garden/beds.md', out: '...', children: [] },
    { kind: 'bullets', items: ['one', 'two'] },
    { kind: 'image', id: 'i1', mediaType: 'image/png', data: 'AAAA', name: 'x.png' }
  ]
}
const pm = L.phoneMessage(msg)
ok('a message reaches the phone as words and its tools, no image', pm.text === 'Beds two and four.\n\n- one\n- two' && pm.tools.length === 1 && pm.tools[0].name === 'Read' && !pm.text.includes('AAAA'), JSON.stringify(pm))
ok('a message that kept its markdown is sent as that', L.phoneMessage({ ...msg, source: '**Beds** two and four.' }).text === '**Beds** two and four.')
const ask = L.phoneEvent({ type: 'permission', sessionId: 's', request: { sessionId: 's', id: 'r9', tool: 'Edit', summary: 'beds.md', shell: false } })
ok('a Guarded question is heard as an ask, with its id', ask?.type === 'ask' && ask.ask.id === 'r9' && ask.thread === 's')
ok('the context meter, usage and the phone sign are not sent', [
  { type: 'context', sessionId: 's', context: { used: 1, window: 2 } },
  { type: 'usage', sessionId: 's', usage: {} },
  { type: 'phone', sessionId: 's', phone: null },
  { type: 'exit', sessionId: 's', code: 0 }
].every((e) => L.phoneEvent(e) === null))
ok('a CLI that stopped badly is said', L.phoneEvent({ type: 'exit', sessionId: 's', code: 1 })?.type === 'error')

/* ---------- on the go ---------- */

ok('an on-the-go thread is told it is read aloud, and to follow the person’s own rule', /read aloud/.test(L.ON_THE_GO) && /rule for when they are on the go/.test(L.ON_THE_GO))
ok('a rule from Settings is added to it, and an empty one adds nothing', L.onTheGoPrompt('Be brief.').endsWith('Their rule for this:\nBe brief.') && L.onTheGoPrompt('  ') === L.ON_THE_GO)

/* ---------- pages on the phone ---------- */

ok('plan.mobile.html is plan.html’s phone version, any case', L.mainOfMobile('a/plan.mobile.html') === 'a/plan.html' && L.mainOfMobile('a/plan.MOBILE.HTM') === 'a/plan.HTM')
ok('plan.html and mobile.html are no phone versions', L.mainOfMobile('a/plan.html') === null && L.mainOfMobile('mobile.html') === null)
const PAGES = [
  { path: 'a/plan.html', title: 'Plan', folder: 'a', edited: 5 },
  { path: 'a/plan.mobile.html', title: 'Plan, phone', folder: 'a', edited: 9 },
  { path: 'b/solo.mobile.html', title: 'Solo', folder: 'b', edited: 3 },
  { path: 'c.html', title: 'C', folder: '.', edited: 7 }
]
const listed = L.phonePages(PAGES, ['c.html', 'notes/x.md', 'a/plan.mobile.html', 'c.html', 'gone.html'], 'a/plan.mobile.html', false)
ok('a phone version folds into its main page, which takes the newer time', listed.pages.length === 3 && listed.pages[0].path === 'a/plan.html' && listed.pages[0].mobile === 'a/plan.mobile.html' && listed.pages[0].edited === 9, JSON.stringify(listed.pages))
ok('a phone version with no main page is a page of its own', listed.pages.some((p) => p.path === 'b/solo.mobile.html' && p.mobile === null))
ok('stars: pages only, each once, in the Mac’s order, a phone version standing for its page', JSON.stringify(listed.starred) === JSON.stringify(['c.html', 'a/plan.html']), JSON.stringify(listed.starred))
ok('home, made a phone version, is its main page; one gone is none', listed.home === 'a/plan.html' && L.phonePages(PAGES, [], 'gone.html', false).home === null)
ok('acts and state of a phone version are its main page’s, when that is there', L.pageOwner('a/plan.mobile.html', (p) => p === 'a/plan.html') === 'a/plan.html' && L.pageOwner('b/solo.mobile.html', () => false) === 'b/solo.mobile.html' && L.pageOwner('c.html', () => true) === 'c.html')
const csp = L.phonePageCsp(false)
ok('a page on the phone: its own files, no connection, no frame, no form, no base', csp.includes("default-src lanes-page:") && csp.includes("connect-src 'none'") && csp.includes("frame-src 'none'") && csp.includes("form-action 'none'") && csp.includes("base-uri 'none'") && !csp.includes('https:') && !csp.includes('unsafe-eval'))
ok('with the web on: https, and only https', L.phonePageCsp(true).includes('connect-src https:') && !L.phonePageCsp(true).includes('http:') )
ok('a vault path asked: words and slashes', L.readVaultAsk('garden/plan.html') === 'garden/plan.html' && L.readVaultAsk('/garden/plan.html') === 'garden/plan.html')
ok('no .., no hidden part, no backslash, no empty part, no NUL', ['a/../b.html', '.lanes/x.json', 'a/.git/x', 'a\\b.html', 'a//b.html', 'a/\0.html', '', 5, null].every((v) => L.readVaultAsk(v) === null))
ok('an act from the phone names its page and carries the intent as a string', L.readPageAct({ path: 'a/plan.html', intent: '{"action":"done"}' })?.path === 'a/plan.html' && L.readPageAct({ path: 'a/plan.html', intent: {} }) === null && L.readPageAct({ path: '../x.html', intent: '{}' }) === null && L.readPageAct({ path: 'a.html', intent: 'x'.repeat(4097) }) === null)
ok('what a page keeps comes as a string of JSON, 64 KB at most', L.readPageKeep({ path: 'a.html', value: '{}' })?.value === '{}' && L.readPageKeep({ path: 'a.html', value: 'x'.repeat(64 * 1024 + 1) }) === null && L.readPageKeep({ path: 'a.html', value: {} }) === null)
ok('a star from the phone names its page and says on or off, nothing else', L.readPageStar({ path: 'a/plan.html', on: true })?.on === true && L.readPageStar({ path: 'a/plan.html', on: 'yes' }) === null && L.readPageStar({ path: '../x.html', on: false }) === null)
const MARKS = ['t-1', 'c.html', 'notes/x.md']
ok('a new star goes last, after threads and notes, which stay', JSON.stringify(L.starPage(MARKS, 'a/plan.html', true)) === JSON.stringify([...MARKS, 'a/plan.html']))
ok('a page starred already, or by its phone version, keeps its place', JSON.stringify(L.starPage(MARKS, 'c.html', true)) === JSON.stringify(MARKS) && JSON.stringify(L.starPage(['a/plan.mobile.html'], 'a/plan.html', true)) === JSON.stringify(['a/plan.mobile.html']))
ok('off takes the page’s star and its phone version’s, and nothing else', JSON.stringify(L.starPage(['t-1', 'a/plan.html', 'c.html', 'a/plan.mobile.html'], 'a/plan.html', false)) === JSON.stringify(['t-1', 'c.html']))
ok('the star store is left as it was', MARKS.length === 3)

/* ---------- the program, run ---------- */

const freePort = () =>
  new Promise((done) => {
    const s = createServer()
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => done(port))
    })
  })

const port = await freePort()
const child = spawn(process.execPath, [join(here, '..', 'link/lanes-link.mjs')], { stdio: ['pipe', 'pipe', 'inherit'] })
const heard = []
const waiters = []
let buf = ''
child.stdout.setEncoding('utf8').on('data', (c) => {
  buf += c
  let nl
  while ((nl = buf.indexOf('\n')) !== -1) {
    const m = JSON.parse(buf.slice(0, nl))
    buf = buf.slice(nl + 1)
    heard.push(m)
    // This check is main: it answers what it is asked.
    if (m.t === 'req') {
      const answer =
        m.op === 'hello' ? { ok: true, data: { version: 1, mac: 'test' } }
          : m.op === 'say' ? { ok: true, audio: Buffer.from('ID3fake').toString('base64'), type: 'audio/mpeg' }
            : m.op === 'page' ? { ok: true, bytes: Buffer.from('<h1>Plan</h1>').toString('base64'), type: 'text/html; charset=utf-8', headers: { 'Content-Security-Policy': "default-src lanes-page:", 'Set-Cookie': 'x=1', 'Access-Control-Allow-Origin': '*' } }
            : m.op === 'pages' || m.op === 'threadLinked' || m.op === 'pathThreads' || m.op === 'pageAct' || m.op === 'pageStar' || m.op === 'attach' || m.op === 'noteWrite' || m.op === 'meetingPart' || m.op === 'meeting' || m.op === 'recording' || m.op === 'recordingState' ? { ok: true, data: { got: m.op, args: m.args } }
            : m.op === 'send' ? { ok: true, data: { got: m.args } }
              : { ok: false, status: 404, error: 'op' }
      child.stdin.write(JSON.stringify({ t: 'res', id: m.id, ...answer }) + '\n')
    }
    for (const w of waiters.splice(0)) w()
  }
})
const until = async (pred, ms = 3000) => {
  const end = Date.now() + ms
  while (!pred()) {
    if (Date.now() > end) return false
    await new Promise((r) => {
      waiters.push(r)
      setTimeout(r, 50)
    })
  }
  return true
}
const call = (method, path, { key, body, raw } = {}) =>
  new Promise((done) => {
    const data = raw ?? (body === undefined ? undefined : JSON.stringify(body))
    const req = request({ host: '127.0.0.1', port, method, path, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(data ? { 'content-type': 'application/json' } : {}) } }, (res) => {
      const parts = []
      res.on('data', (c) => parts.push(c))
      res.on('end', () => done({ status: res.statusCode, type: res.headers['content-type'] ?? '', headers: res.headers, body: Buffer.concat(parts) }))
    })
    req.on('error', (e) => done({ status: 0, error: String(e) }))
    if (data) req.write(data)
    req.end()
  })

child.stdin.write(JSON.stringify({ t: 'init', token, port, host: 'loopback' }) + '\n')
ok('the link says where it listens', await until(() => heard.some((m) => m.t === 'listening')), JSON.stringify(heard))
const where = heard.find((m) => m.t === 'listening')
ok('and it is the loopback a check asked for, on the port given', where?.host === '127.0.0.1' && where?.port === port)

const reqsBefore = () => heard.filter((m) => m.t === 'req').length
let r = await call('GET', '/v1/hello')
ok('no key: 401, and nothing reaches main', r.status === 401 && reqsBefore() === 0)
r = await call('GET', '/v1/hello', { key: Buffer.alloc(32, 8).toString('base64url') })
ok('the wrong key: 401, and nothing reaches main', r.status === 401 && reqsBefore() === 0)
r = await call('GET', '/v1/hello', { key: token })
ok('the key: main is asked, and its answer comes back', r.status === 200 && JSON.parse(r.body).mac === 'test' && reqsBefore() === 1, String(r.body))
r = await call('GET', '/v1/nowhere', { key: token })
ok('a route there is none of: 404, main not asked', r.status === 404 && reqsBefore() === 1)
const id = '0b6c7c2e-4a5b-4c3d-9e8f-123456789abc'
r = await call('POST', `/v1/threads/${id}/send`, { key: token, body: { text: 'Mark them in the note.' } })
const got = r.status === 200 ? JSON.parse(r.body).got : null
ok('a send reaches main with its thread and its words', got?.thread === id && got?.body?.text === 'Mark them in the note.', String(r.body))
r = await call('POST', '/v1/threads/not-an-id/send', { key: token, body: { text: 'x' } })
ok('a thread that is no session id is no route', r.status === 404)
r = await call('POST', '/v1/say', { key: token, raw: '{not json' })
ok('a body that is not JSON: 400', r.status === 400)
r = await call('POST', '/v1/say', { key: token, raw: JSON.stringify({ text: 'x'.repeat(300 * 1024) }) })
ok('a body past 256 KB: 413', r.status === 413 || r.status === 0)
r = await call('POST', '/v1/attach', { key: token, body: { type: 'image/jpeg', data: 'A'.repeat(400 * 1024) } })
ok('a photo past 256 KB still reaches main', r.status === 200 && JSON.parse(r.body).got === 'attach', String(r.body).slice(0, 200))
r = await call('POST', '/v1/note', { key: token, body: { path: 'x.md', body: 'y'.repeat(300 * 1024), base: 1 } })
ok('so does a long note written back', r.status === 200 && JSON.parse(r.body).got === 'noteWrite', String(r.body).slice(0, 200))
r = await call('POST', '/v1/meetings/part', { key: token, body: { id: MEETING, index: 0, data: 'A'.repeat(5 * 1024 * 1024) } })
ok('a 4 MB piece of a meeting reaches main', r.status === 200 && JSON.parse(r.body).got === 'meetingPart', String(r.body).slice(0, 200))
r = await call('POST', '/v1/meetings', { key: token, body: { id: MEETING, text: 'w '.repeat(200 * 1024) } })
ok('so does a meeting with a long transcript', r.status === 200 && JSON.parse(r.body).got === 'meeting', String(r.body).slice(0, 200))
r = await call('POST', '/v1/recordings', { key: token, body: { id: MEETING, kind: 'voice', count: 1 } })
ok('a recording sent whole reaches main as one', r.status === 200 && JSON.parse(r.body).got === 'recording', String(r.body).slice(0, 200))
r = await call('GET', `/v1/recordings/state?id=${MEETING}`, { key: token })
ok('and where it stands is asked by its id', r.status === 200 && JSON.parse(r.body).got === 'recordingState' && JSON.parse(r.body).args?.query?.id === MEETING, String(r.body).slice(0, 200))
r = await call('POST', '/v1/say', { key: token, body: { text: 'Beds two and four.' } })
ok('a line said comes back as audio', r.status === 200 && r.type === 'audio/mpeg' && r.body.toString() === 'ID3fake')

r = await call('GET', '/v1/page?path=a%2Fplan.html', { key: token })
ok('a page comes back as its bytes, with its type and its policy', r.status === 200 && r.type === 'text/html; charset=utf-8' && r.body.toString() === '<h1>Plan</h1>' && r.headers?.['content-security-policy'] === 'default-src lanes-page:', JSON.stringify(r.headers))
ok('and with no header main may not set (a cookie, CORS)', r.headers && !('set-cookie' in r.headers) && !('access-control-allow-origin' in r.headers))
r = await call('GET', `/v1/threads/${id}/linked`, { key: token })
ok('a thread’s notes and pages reach main with the thread', r.status === 200 && JSON.parse(r.body).got === 'threadLinked' && JSON.parse(r.body).args.thread === id)
r = await call('GET', '/v1/path/threads?path=a%2Fplan.html', { key: token })
ok('a note’s threads reach main with the path', r.status === 200 && JSON.parse(r.body).args.query.path === 'a/plan.html')
r = await call('POST', '/v1/page/act', { key: token, body: { path: 'a/plan.html', intent: '{}' } })
ok('a page’s act reaches main with its body', r.status === 200 && JSON.parse(r.body).args.body.path === 'a/plan.html')
r = await call('GET', '/v1/pages', { key: token })
ok('the pages are main’s to list', r.status === 200 && JSON.parse(r.body).got === 'pages')
r = await call('POST', '/v1/page/star', { key: token, body: { path: 'a/plan.html', on: true } })
ok('a star from the phone reaches main with its body', r.status === 200 && JSON.parse(r.body).got === 'pageStar' && JSON.parse(r.body).args.body.on === true)

// The stream: a phone listening hears an event main hands the link.
const events = []
const sse = request({ host: '127.0.0.1', port, method: 'GET', path: '/v1/events', headers: { authorization: `Bearer ${token}` } }, (res) => {
  res.setEncoding('utf8').on('data', (c) => events.push(c))
  res.on('end', () => events.push('<ended>'))
})
sse.on('error', () => events.push('<error>'))
sse.end()
ok('main is told a phone is listening', await until(() => heard.some((m) => m.t === 'phones' && m.n === 1)))
child.stdin.write(JSON.stringify({ t: 'event', event: { type: 'started', thread: id, at: 1 } }) + '\n')
ok('an event reaches the phone as a server-sent event', await until(() => events.join('').includes('event: started\ndata: {"type":"started"')), events.join(''))

// A new key: the old phone's stream ends, and its key stops working.
const fresh = Buffer.alloc(32, 9).toString('base64url')
child.stdin.write(JSON.stringify({ t: 'token', token: fresh }) + '\n')
ok('pairing another phone ends the old one’s stream', await until(() => events.includes('<ended>')))
r = await call('GET', '/v1/hello', { key: token })
ok('and the old key is refused', r.status === 401)
r = await call('GET', '/v1/hello', { key: fresh })
ok('while the new one is let in', r.status === 200)

// Thirty refusals in a minute, and nobody is listened to for that minute.
for (let i = 0; i < 30; i++) await call('GET', '/v1/hello', { key: 'x' })
r = await call('GET', '/v1/hello', { key: fresh })
ok('after thirty refusals the link stops listening, even to the key', r.status === 429)

child.stdin.end()
ok('when main goes, the link goes', await new Promise((done) => {
  const timer = setTimeout(() => done(false), 3000)
  child.on('exit', () => {
    clearTimeout(timer)
    done(true)
  })
}))

console.log(`link: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
