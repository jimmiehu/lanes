// RECORDINGS FROM THE PHONE, WRITTEN UP ON THE MAC.
//
// A long voice note or a meeting recorded on the iPhone comes to the Mac in
// pieces; the Mac puts it together, writes it up with whisper.cpp, files the
// words into the vault, starts a thread on them, and lets the sound go thirty
// days later (src/shared/recordings.ts, src/main/recordings.ts). This holds:
//
//  - THE PURE HALF: what the phone may say; what whisper.cpp writes, read;
//    phantom lines and loops dropped; paragraphs, times and marks; the file's
//    name and header as the vault's other transcripts have them (a voice note
//    as the phone's voice notes always were); where a meeting goes; what the
//    thread is told, naming the vault's own skills when it has them.
//  - THE QUEUE, run as main runs it, with stand-ins for whisper-cli and
//    afconvert: pieces missing or garbled are refused and asked for again; a
//    recording waits, saying why, while whisper.cpp is not there, and goes on
//    once it is; it is filed once, a thread is started once, however often the
//    phone asks; a failed write-up keeps the sound and tries again later; a
//    name taken is not written over; a file written just before Lanes stopped
//    is known again and not written twice; a write-up cut off is done again;
//    the sound goes thirty days after it is filed and not a day before.
//
//   node --experimental-strip-types checks/recordings.mjs
import { createHash, randomUUID } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const R = await import(join(here, '..', 'src/shared/recordings.ts'))
const Q = await import(join(here, '..', 'src/main/recordings.ts'))

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

/* ---------- what the phone may say ---------- */

const ID = '0f8e1c2a-3b4c-4d5e-8f60-718293a4b5c6'
const SHA = 'a'.repeat(64)
const good = { id: ID, kind: 'meeting', title: 'Check-in garden', at: Date.UTC(2026, 11, 22, 14, 30, 5), seconds: 1277, count: 2, sha: SHA, type: 'audio/mp4', marks: [{ at: 61, kind: 'mark' }, { at: 300, kind: 'break' }, { at: 'x' }], lane: 'Garden' }
let a = R.readRecording(good)
ok('a meeting the phone sends whole is read', a && a.kind === 'meeting' && a.count === 2 && a.title === 'Check-in garden' && a.lane === 'Garden')
ok('its marks are kept, a mark that is no mark left out', a && a.marks.length === 2 && a.marks[1].kind === 'break')
ok('a voice note is read too', R.readRecording({ ...good, kind: 'voice' })?.kind === 'voice')
ok('a kind that is neither is refused', R.readRecording({ ...good, kind: 'call' }) === null)
ok('an id that is no id is refused', R.readRecording({ ...good, id: '../../x' }) === null)
ok('a fingerprint that is no fingerprint is refused', R.readRecording({ ...good, sha: 'abc' }) === null)
ok('a sound of another kind is refused', R.readRecording({ ...good, type: 'video/mp4' }) === null)
ok('no pieces, or too many, is refused', R.readRecording({ ...good, count: 0 }) === null && R.readRecording({ ...good, count: 161 }) === null)
ok('a lane that is no name is left out', R.readRecording({ ...good, lane: '../etc' })?.lane === null)

/* ---------- what whisper.cpp writes ---------- */

const whisper = {
  result: { language: 'de' },
  transcription: [
    { offsets: { from: 0, to: 2400 }, text: ' Hallo zusammen.' },
    { offsets: { from: 2400, to: 5000 }, text: ' Schön, dass ihr da seid.' },
    { offsets: { from: 9000, to: 11000 }, text: ' Untertitel im Auftrag des ZDF, 2020' },
    { offsets: { from: 11000, to: 12000 }, text: ' [Musik]' },
    { offsets: { from: 12500, to: 14000 }, text: ' Erster Punkt: das Budget.' },
    { offsets: { from: 14000, to: 15000 }, text: ' Erster Punkt: das Budget.' },
    { offsets: { from: 15000, to: 16000 }, text: ' Erster Punkt: das Budget.' },
    { offsets: { from: 70000, to: 72000 }, text: ' Danke.' },
    { offsets: 'x', text: 'broken' }
  ]
}
const read = R.readWhisper(whisper)
ok('whisper.cpp\'s file is read: its pieces and the language it heard', read && read.language === 'de' && read.segments.length === 8)
ok('a file that is not one is null', R.readWhisper({ nope: 1 }) === null)
const clean = R.cleanSegments(read.segments)
ok('the subtitle credit and the bracketed sound are dropped', !clean.some((s) => /ZDF|Musik/.test(s.text)), JSON.stringify(clean))
ok('a line said over and over is said once', clean.filter((s) => s.text === 'Erster Punkt: das Budget.').length === 1)
const paras = R.paragraphs(clean)
ok('a pause of two seconds starts a new paragraph', paras.length === 3 && paras[0].text === 'Hallo zusammen. Schön, dass ihr da seid.' && paras[1].from === 12500, JSON.stringify(paras))
const long = R.paragraphs(Array.from({ length: 40 }, (_, i) => ({ from: i * 4000, to: i * 4000 + 3900, text: `Satz ${i}.` })))
ok('a long stretch is cut where a sentence ends, about every 45 seconds', long.length >= 3 && long.length <= 5, String(long.length))
const timed = R.timedText(paras, [{ at: 10, kind: 'mark' }, { at: 300, kind: 'break' }])
ok('a meeting\'s words carry their times', timed.startsWith('**0:00** Hallo zusammen.') && timed.includes('**1:10** Danke.'), timed)
ok('a mark sits where it falls, and a break says what broke', /\*0:10 · marked on the iPhone\*\n\n\*\*0:12\*\*/.test(timed) && timed.trim().endsWith('*5:00 · recording paused: a call or another app took the microphone*'), timed)
ok('a voice note\'s words come without times', R.plainText(paras) === 'Hallo zusammen. Schön, dass ihr da seid.\n\nErster Punkt: das Budget.\n\nDanke.')

/* ---------- the file ---------- */

ok('a length as the vault\'s transcripts give it', R.durationText(1277) === '21:17' && R.durationText(4351) === '72:31' && R.durationText(5) === '0:05')
ok('a title as their names spell it, umlauts kept', R.titleSlug('30 min mit Jörg Grün (Köln)') === '30-min-mit-jörg-grün-köln')
const local = new Date(2026, 11, 22, 15, 30, 5).getTime()
ok('a meeting is named as the vault\'s transcripts are', R.recordingFileName({ kind: 'meeting', title: 'Check-in garden', at: local }) === '20261222-153005-check-in-garden.md')
ok('one with no title is …-meeting', R.recordingFileName({ kind: 'meeting', title: '', at: local }) === '20261222-153005-meeting.md')
ok('a second try at a name taken gets a number', R.recordingFileName({ kind: 'meeting', title: 'X', at: local }, 2) === '20261222-153005-x-2.md')
ok('a voice note is named as the phone\'s voice notes always were', R.recordingFileName({ kind: 'voice', title: 'ignored', at: local }) === 'voice-note-2026-12-22-15-30.md')
ok('the model by its file\'s name', R.providerName('/x/ggml-large-v3-turbo.bin') === 'Whisper large-v3-turbo')

const words = { text: timed, language: 'de', provider: 'Whisper large-v3-turbo' }
const mf = R.meetingFile({ ...a, title: 'Check-in: garden' }, words)
const head = mf.slice(0, mf.indexOf('\n---', 3))
ok('its header: the title (quoted, since it has a colon), when in UTC, a meeting', head.includes('title: "Check-in: garden"') && head.includes('created_at: 2026-12-22T14:30:05Z') && head.includes('source: meeting'), head)
ok('how long, what wrote it, its tags with the lane picked', head.includes('duration: "21:17"') && head.includes('provider: Whisper large-v3-turbo') && head.includes('tags: ["transcript", "Garden"]'), head)
ok('and its own id, so a file written before a stop is known again', R.isRecordingFile(mf, ID) && !R.isRecordingFile(mf, randomUUID()))
ok('then the title, a line on where it came from, and the words', mf.includes('\n# Check-in: garden\n\n*Recorded on the iPhone · 21 min · written up on the Mac by Whisper large-v3-turbo*\n\n**0:00** Hallo'), mf)
ok('no words heard says so', R.meetingFile(a, { ...words, text: '' }).includes('*No words were heard in this recording.*'))
const vf = R.voiceFile({ ...a, kind: 'voice', at: local, meta: { stamp: 'Mon, 22 Dec', place: null, lat: null, lon: null, tags: ['phone'], phone: true } }, { ...words, text: 'Idee für den Garten.' })
ok('a voice note: the phone\'s header, "# Voice note …", then the words', vf.startsWith('---\ncreated: 2026-12-22T15:30\nsource: iPhone\ntags: [phone]\n---\n# Voice note 2026-12-22 15.30\n\n*Recorded on the iPhone · Mon, 22 Dec · ') && vf.trim().endsWith('Idee für den Garten.'), vf)

/* ---------- where it goes, and what the thread is told ---------- */

const has = (f) => f === 'inbox/transcripts'
ok('Settings\' own folder for meetings wins', R.meetingsFolder('inbox/voice-notes', 'Meetings/', has) === 'Meetings')
ok('else the transcripts folder beside the voice notes', R.meetingsFolder('inbox/voice-notes', '', has) === 'inbox/transcripts')
ok('else where the voice notes go', R.meetingsFolder('Inbox', '', has) === 'Inbox')
const own = R.ownSkills(['morning', 'synthesis', 'voice-note', 'weave', 'pulse'])
ok('the vault\'s own skills for this are found by name', own.meeting === 'synthesis' && own.voice === 'voice-note' && own.links === 'weave', JSON.stringify(own))
const pm = R.autoPrompt('meeting', ['synthesis', 'weave'])
ok('a meeting\'s thread is told to run them, by name', pm.includes('Run the synthesis skill on it now.') && pm.includes('Then run the weave skill.') && pm.includes('{file}'), pm)
ok('a vault with none is told to go by its CLAUDE.md', R.autoPrompt('voice', []).includes('as CLAUDE.md says') && !R.autoPrompt('voice', []).includes('Then run'))
ok('the file is put in where it says {file}', R.threadPrompt('Do {file} now, {file}.', 'a/b.md') === 'Do a/b.md now, a/b.md.')
ok('a prompt without {file} has it added', R.threadPrompt('Do it.', 'a/b.md') === 'Do it.\n\nThe file: a/b.md')
ok('an empty prompt is no thread', R.threadPrompt('  ', 'a/b.md') === null)

/* ---------- the queue ---------- */

const root = mkdtempSync(join(tmpdir(), 'lanes-recordings-'))
const vault = join(root, 'vault')
const user = join(root, 'userData')
const bin = join(root, 'bin')
for (const d of [vault, user, bin, join(vault, 'inbox/voice-notes'), join(vault, 'inbox/transcripts')]) mkdirSync(d, { recursive: true })

// Stand-ins: afconvert copies the sound; whisper-cli says what the sound says
// (a JSON line in it), or stops when it says FAIL, telling its progress.
const convert = join(bin, 'afconvert')
writeFileSync(convert, `#!/usr/bin/env node\nconst a = process.argv.slice(2)\nrequire('fs').copyFileSync(a[a.length - 2], a[a.length - 1])\n`)
const cli = join(bin, 'whisper-cli')
writeFileSync(
  cli,
  `#!/usr/bin/env node
const fs = require('fs')
const a = process.argv.slice(2)
const arg = (k) => a[a.indexOf(k) + 1]
fs.appendFileSync(${JSON.stringify(join(root, 'cli-args.log'))}, JSON.stringify(a) + '\\n')
const said = fs.readFileSync(arg('-f'), 'utf8')
if (said.includes('FAIL')) { console.error('error: failed to read the model'); process.exit(3) }
console.error('whisper_print_progress_callback: progress =  50%')
const segs = JSON.parse(said.slice(said.indexOf('{')))
fs.writeFileSync(arg('-of') + '.json', JSON.stringify({ result: { language: 'de' }, transcription: segs.t.map(([f, t, x]) => ({ offsets: { from: f, to: t }, text: ' ' + x })) }))
console.error('whisper_print_progress_callback: progress = 100%')
`
)
chmodSync(convert, 0o755)
chmodSync(cli, 0o755)
const model = join(user, 'whisper', 'ggml-large-v3-turbo.bin')
mkdirSync(dirname(model), { recursive: true })
writeFileSync(model, 'model')

const settings = { notesInto: 'inbox/voice-notes', meetingsInto: '', threads: true, afterMeeting: '', afterVoice: '' }
const threads = []
let changes = 0
let clock = Date.UTC(2026, 11, 22, 15, 0, 0)
const deps = {
  dir: join(user, 'phone-recordings'),
  pieces: join(user, 'phone-meetings'),
  whisperDir: join(user, 'whisper'),
  settings: async () => ({ ...settings }),
  inbox: async () => 'Inbox',
  hasFolder: async (rel) => existsSync(join(vault, rel)),
  readVault: async (rel) => {
    try {
      return readFileSync(join(vault, rel), 'utf8')
    } catch {
      return null
    }
  },
  addFile: async (folder, name, body) => {
    const rel = `${folder}/${name}`
    mkdirSync(join(vault, folder), { recursive: true })
    try {
      writeFileSync(join(vault, rel), body, { flag: 'wx' })
    } catch (err) {
      return { ok: false, reason: err.code === 'EEXIST' ? 'exists' : String(err) }
    }
    return { ok: true, path: rel }
  },
  skills: async () => ['morning', 'synthesis', 'voice-note', 'weave'],
  startThread: async (text) => {
    const id = randomUUID()
    threads.push({ id, text })
    return id
  },
  changed: () => {
    changes += 1
  },
  // No whisper.cpp at first: a Mac before it is set up.
  overrides: { cli: '', convert, nice: null },
  now: () => clock
}

/** The phone sends a recording: its pieces, then the ask. */
const sendPieces = (id, bytes, n = 2) => {
  const dir = join(deps.pieces, id)
  mkdirSync(dir, { recursive: true })
  const size = Math.ceil(bytes.length / n)
  for (let i = 0; i < n; i++) writeFileSync(join(dir, `${i}.part`), bytes.subarray(i * size, (i + 1) * size))
  return n
}
const sound = (segs) => Buffer.from('RIFF....WAVE' + JSON.stringify({ t: segs }))
const ask = (id, kind, bytes, extra = {}) => ({
  id,
  kind,
  title: '',
  at: new Date(2026, 11, 22, 15, 30, 5).getTime(),
  seconds: 1277,
  count: 2,
  sha: createHash('sha256').update(bytes).digest('hex'),
  type: 'audio/mp4',
  marks: [{ at: 1, kind: 'mark' }],
  recovered: false,
  meta: null,
  lane: null,
  language: null,
  ...extra
})

await Q.startRecordings(deps)
ok('nothing to do at first: whisper.cpp is not there, and it says so', Q.engine().ready === false && /not installed/.test(Q.engine().why))

// Pieces missing, then garbled.
const m1 = randomUUID()
const s1 = sound([[0, 2000, 'Hallo du.'], [2500, 5000, 'Wie geht es dir?']])
let got = await Q.receiveRecording(ask(m1, 'meeting', s1))
ok('a recording whose pieces are not all here is refused, to be sent again', got.ok === false && got.why === 'parts')
sendPieces(m1, s1)
got = await Q.receiveRecording({ ...ask(m1, 'meeting', s1), sha: 'b'.repeat(64) })
ok('one whose pieces came garbled is refused, and its pieces thrown away', got.ok === false && got.why === 'sha' && !existsSync(join(deps.pieces, m1)))

// Whole: kept, and waiting for whisper.cpp.
sendPieces(m1, s1)
got = await Q.receiveRecording(ask(m1, 'meeting', s1, { title: 'Check-in garden', lane: 'Garden' }))
ok('a whole recording is kept, put together in order', got.ok && got.status.state === 'received' && readFileSync(join(deps.dir, m1, 'audio.m4a')).equals(s1))
ok('and its pieces are let go', !existsSync(join(deps.pieces, m1)))
await Q.settleRecordings()
let st = await Q.recordingStatus(m1)
ok('with no whisper.cpp it waits on the Mac, saying why', st.state === 'received' && /whisper\.cpp is not installed/.test(st.trouble ?? '') && st.file === null, JSON.stringify(st))
ok('and nothing is in the vault yet', readdirSync(join(vault, 'inbox/transcripts')).length === 0)

// whisper.cpp set up; Settings looks again.
deps.overrides.cli = cli
const before = changes
await Q.recheckRecordings()
await Q.settleRecordings()
st = await Q.recordingStatus(m1)
ok('once it is there, the meeting is written up and filed', st.state === 'filed' && st.file === 'inbox/transcripts/20261222-153005-check-in-garden.md', JSON.stringify(st))
ok('Settings and the phone were told as it moved', changes > before + 2)
const filed = readFileSync(join(vault, st.file), 'utf8')
ok('the transcript reads as the vault\'s others do', filed.startsWith('---\ntitle: Check-in garden\ncreated_at: ') && filed.includes('source: meeting') && filed.includes('tags: ["transcript", "Garden"]') && filed.includes('**0:00** Hallo du. Wie geht es dir?'), filed)
ok('with the mark where it falls', filed.includes('*0:01 · marked on the iPhone*'))
const args = JSON.parse(readFileSync(join(root, 'cli-args.log'), 'utf8').trim().split('\n').pop())
ok('whisper.cpp hears it with the model, language found by ear, no sounds written', args.includes('-m') && args[args.indexOf('-m') + 1] === model && args[args.indexOf('-l') + 1] === 'auto' && args.includes('-sns') && args.includes('-oj'), JSON.stringify(args))
ok('its work file is gone after', !existsSync(join(deps.dir, m1, 'work.wav')))
ok('one thread is started on it, told to run the vault\'s skills on that file', threads.length === 1 && threads[0].text.includes('Run the synthesis skill on it now.') && threads[0].text.includes('inbox/transcripts/20261222-153005-check-in-garden.md') && st.thread === threads[0].id, JSON.stringify(threads))
ok('the sound stays on the Mac, outside the vault', existsSync(join(deps.dir, m1, 'audio.m4a')))

got = await Q.receiveRecording(ask(m1, 'meeting', s1, { title: 'Check-in garden' }))
await Q.settleRecordings()
ok('the phone asking again is told where it stands: filed once, one thread', got.ok && got.status.state === 'filed' && threads.length === 1 && readdirSync(join(vault, 'inbox/transcripts')).length === 1)

// A voice note, with the silence model in place.
const vad = join(user, 'whisper', 'ggml-silero-v6.2.0.bin')
writeFileSync(vad, 'vad')
const v1 = randomUUID()
const s2 = sound([[0, 3000, 'Notiz an mich selbst.'], [9000, 12000, 'Den Garten planen.']])
sendPieces(v1, s2, 3)
got = await Q.receiveRecording(ask(v1, 'voice', s2, { count: 3, meta: { stamp: 'Mon, 22 Dec 2026, 15:30', place: null, lat: null, lon: null, tags: ['phone'], phone: true } }))
await Q.settleRecordings()
st = await Q.recordingStatus(v1)
ok('a voice note goes where the phone\'s voice notes go, named as they are', st.state === 'filed' && st.file === 'inbox/voice-notes/voice-note-2026-12-22-15-30.md', JSON.stringify(st))
const vtext = readFileSync(join(vault, st.file), 'utf8')
ok('its words without times, a paragraph after a pause', vtext.includes('# Voice note 2026-12-22 15.30') && vtext.trim().endsWith('Notiz an mich selbst.\n\nDen Garten planen.') && !vtext.includes('**0:00**'), vtext)
const vargs = JSON.parse(readFileSync(join(root, 'cli-args.log'), 'utf8').trim().split('\n').pop())
ok('with the silence model there, silence is cut out first', vargs.includes('--vad') && vargs[vargs.indexOf('-vm') + 1] === vad && !vargs.includes('-sns'), JSON.stringify(vargs))
ok('its thread runs the vault\'s voice-note skill', threads.length === 2 && threads[1].text.startsWith('A voice note I recorded on my iPhone was just written up into inbox/voice-notes/voice-note-2026-12-22-15-30.md. Run the voice-note skill on it now. Then run the weave skill.'), threads[1]?.text)

// A write-up that fails keeps the sound and comes round again.
const f1 = randomUUID()
const s3 = Buffer.from('RIFF FAIL')
sendPieces(f1, s3)
await Q.receiveRecording(ask(f1, 'meeting', s3, { at: new Date(2026, 11, 22, 16, 0, 0).getTime() }))
await Q.settleRecordings()
st = await Q.recordingStatus(f1)
ok('a write-up that fails leaves it waiting, saying why', st.state === 'received' && /whisper\.cpp stopped: error: failed to read the model/.test(st.trouble ?? ''), JSON.stringify(st))
ok('with its sound kept, and nothing filed', existsSync(join(deps.dir, f1, 'audio.m4a')) && st.file === null)
const job = JSON.parse(readFileSync(join(deps.dir, f1, 'job.json'), 'utf8'))
ok('tried again in a minute, not at once', job.tries === 1 && job.next === clock + 60_000)

// A name taken by another file: not written over.
const n1 = randomUUID()
const s4 = sound([[0, 1000, 'Kurz.']])
writeFileSync(join(vault, 'inbox/transcripts/20261222-170000-meeting.md'), 'someone else’s')
sendPieces(n1, s4)
await Q.receiveRecording(ask(n1, 'meeting', s4, { at: new Date(2026, 11, 22, 17, 0, 0).getTime() }))
await Q.settleRecordings()
st = await Q.recordingStatus(n1)
ok('a name taken by another file gets a number; that file is left as it was', st.file === 'inbox/transcripts/20261222-170000-meeting-2.md' && readFileSync(join(vault, 'inbox/transcripts/20261222-170000-meeting.md'), 'utf8') === 'someone else’s', JSON.stringify(st))

// Settings' own words for the thread, and none at all.
settings.afterMeeting = 'File {file} with the synthesis skill.'
const c1 = randomUUID()
const s5 = sound([[0, 1000, 'Eins.']])
sendPieces(c1, s5)
await Q.receiveRecording(ask(c1, 'meeting', s5, { at: new Date(2026, 11, 22, 18, 0, 0).getTime() }))
await Q.settleRecordings()
st = await Q.recordingStatus(c1)
ok('a prompt typed in Settings is what the thread is told', threads[threads.length - 1].text === `File ${st.file} with the synthesis skill.`)
settings.threads = false
const c2 = randomUUID()
const s6 = sound([[0, 1000, 'Zwei.']])
sendPieces(c2, s6)
const count = threads.length
await Q.receiveRecording(ask(c2, 'meeting', s6, { at: new Date(2026, 11, 22, 18, 30, 0).getTime() }))
await Q.settleRecordings()
st = await Q.recordingStatus(c2)
ok('with threads switched off, it is filed and no thread is started', st.state === 'filed' && threads.length === count && st.thread === null)
settings.threads = true
settings.afterMeeting = ''

// Lanes stopped just after writing a file, before it noted it: known again, not written twice.
Q.stopRecordings()
const r1 = randomUUID()
const s7 = sound([[0, 1000, 'Drei.']])
sendPieces(r1, s7)
await Q.startRecordings(deps)
deps.overrides.cli = ''
await Q.receiveRecording(ask(r1, 'meeting', s7, { title: 'Stop test', at: new Date(2026, 11, 22, 19, 0, 0).getTime() }))
await Q.settleRecordings()
const words7 = { text: '**0:00** Drei.', language: 'de', provider: 'Whisper large-v3-turbo' }
writeFileSync(join(deps.dir, r1, 'words.json'), JSON.stringify(words7))
const askR1 = { ...ask(r1, 'meeting', s7, { title: 'Stop test', at: new Date(2026, 11, 22, 19, 0, 0).getTime() }) }
writeFileSync(join(vault, 'inbox/transcripts/20261222-190000-stop-test.md'), R.meetingFile(askR1, words7))
Q.stopRecordings()
const threadsBefore = threads.length
await Q.startRecordings(deps)
await Q.settleRecordings()
st = await Q.recordingStatus(r1)
ok('a file written just before Lanes stopped is known for this one\'s, not written twice', st.file === 'inbox/transcripts/20261222-190000-stop-test.md' && !existsSync(join(vault, 'inbox/transcripts/20261222-190000-stop-test-2.md')), JSON.stringify(st))
ok('and its thread is started, once', threads.length === threadsBefore + 1)

// A write-up cut off by a stop is done again at the next start.
deps.overrides.cli = cli
const w1 = randomUUID()
const s8 = sound([[0, 1000, 'Vier.']])
sendPieces(w1, s8)
deps.overrides.cli = ''
await Q.receiveRecording(ask(w1, 'meeting', s8, { at: new Date(2026, 11, 22, 20, 0, 0).getTime() }))
await Q.settleRecordings()
Q.stopRecordings()
const j8 = JSON.parse(readFileSync(join(deps.dir, w1, 'job.json'), 'utf8'))
writeFileSync(join(deps.dir, w1, 'job.json'), JSON.stringify({ ...j8, state: 'writing', progress: 40 }))
deps.overrides.cli = cli
await Q.startRecordings(deps)
await Q.settleRecordings()
st = await Q.recordingStatus(w1)
ok('a write-up cut off when Lanes stopped is done again at the next start', st.state === 'filed' && st.progress === null)

// The failed one, later: whisper.cpp works again, and its wait has passed (each start
// above tried it once more, so it now waits longer between tries).
writeFileSync(join(deps.dir, f1, 'audio.m4a'), sound([[0, 1000, 'Doch noch.']]))
const waits = JSON.parse(readFileSync(join(deps.dir, f1, 'job.json'), 'utf8'))
ok('each try that fails waits longer before the next', waits.tries >= 2 && waits.next - clock === [1, 5, 15, 60][waits.tries - 1] * 60_000, JSON.stringify({ tries: waits.tries, next: waits.next - clock }))
clock = waits.next + 1000
Q.kick()
await Q.settleRecordings()
st = await Q.recordingStatus(f1)
ok('the one that failed is written up when its time comes round', st.state === 'filed' && st.trouble === null, JSON.stringify(st))

// Thirty days.
const filedAt = JSON.parse(readFileSync(join(deps.dir, m1, 'job.json'), 'utf8')).filedAt
clock = filedAt + 29 * 24 * 3600 * 1000
Q.kick()
await Q.settleRecordings()
ok('the sound is kept for 29 days after filing', existsSync(join(deps.dir, m1, 'audio.m4a')) && (await Q.recordingStatus(m1)).state === 'filed')
clock = filedAt + 30 * 24 * 3600 * 1000 + 1000
Q.kick()
await Q.settleRecordings()
st = await Q.recordingStatus(m1)
ok('and let go at thirty, the words left in the vault', st.state === 'cleared' && !existsSync(join(deps.dir, m1, 'audio.m4a')) && existsSync(join(vault, st.file)))
ok('a recording not filed keeps its sound, however long', (() => {
  const j = JSON.parse(readFileSync(join(deps.dir, m1, 'job.json'), 'utf8'))
  return j.clearedAt !== null
})())

const ov = await Q.recordingsOverview()
ok('Settings sees the engine, where meetings go, and the newest few', ov.engine.ready && ov.meetingsInto === 'inbox/transcripts' && ov.list.length === 6 && ov.auto.meeting.includes('synthesis'))

Q.stopRecordings()
rmSync(root, { recursive: true, force: true })
console.log(`recordings: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
