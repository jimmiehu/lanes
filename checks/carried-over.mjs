// A THREAD THAT RAN OUT OF CONTEXT GOES ON QUIETLY.
//
// When a thread fills its context window the CLI summarises everything so far
// and carries on in the same transcript: a `compact_boundary` system line, then
// the summary as a USER line, marked `isCompactSummary` and
// `isVisibleInTranscriptOnly`:
//
//   This session is being continued from a previous conversation that ran out
//   of context. The summary below covers the earlier portion of the
//   conversation. …
//
// The transcript reader took that line for something the reader had said. On
// the phone every thread that had run out of context showed pages of summary in
// the reader's own bubble, as if they had started a new conversation with a
// handover, and the Mac showed the same once the thread was opened again —
// while the live stream showed nothing. Red before: the summary read back as a
// `you` turn, Claude's turn split in two around it, ⌘K finding its words, the
// summary's links counted again, and a thread that compacted just as you
// spoke reading as waiting on you.
//
// This runs main's own `src/main/sessions.ts`, bundled for node, over
// transcripts shaped like the ones the CLI writes for an automatic compaction
// mid-turn, one at the start of a turn, and a `/compact` typed by hand. Writes
// only under a throwaway vault's own directory in ~/.claude/projects, and
// removes it after.
//
//   node checks/carried-over.mjs
import { build } from 'esbuild'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-carried-over-')))
const vault = join(work, 'vault')
await mkdir(join(vault, 'garden'), { recursive: true })
await writeFile(join(vault, 'garden', 'beds.md'), '# Beds\n')
const sessions = join(homedir(), '.claude', 'projects', vault.replace(/[^a-zA-Z0-9]/g, '-'))
await mkdir(sessions, { recursive: true })

await build({
  stdin: {
    contents:
      "export { setVault } from './src/main/config.ts'\n" +
      "export { loadThread, saidIn, distill } from './src/main/sessions.ts'\n" +
      "export { phoneMessage } from './src/shared/link.ts'\n",
    resolveDir: join(here, '..'),
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'reader.mjs'),
  logLevel: 'error'
})
const { loadThread, saidIn, distill, phoneMessage, setVault } = await import(pathToFileURL(join(work, 'reader.mjs')).href)
setVault(vault)

let pass = 0
let fail = 0
const ok = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

let parent = null
let n = 0
const at = Date.parse('2026-12-11T10:00:00Z')
const line = (id, o) => {
  n += 1
  const uuid = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
  const l = { parentUuid: parent, isSidechain: false, uuid, timestamp: new Date(at + n * 1000).toISOString(), cwd: vault, sessionId: id, userType: 'external', ...o }
  parent = uuid
  return l
}
const write = async (id, ls) => {
  parent = null
  const out = ls.map((o) => line(id, o))
  await writeFile(join(sessions, `${id}.jsonl`), `${out.map((l) => JSON.stringify(l)).join('\n')}\n`)
  return out
}
const said = (text) => ({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } })
const answer = (text) => ({ type: 'assistant', message: { role: 'assistant', model: 'claude-opus-4-8', content: [{ type: 'text', text }] } })
const toolUse = (id, cmd) => ({ type: 'assistant', message: { role: 'assistant', model: 'claude-opus-4-8', content: [{ type: 'tool_use', id, name: 'Bash', input: { command: cmd } }] } })
const toolResult = (id, out) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: out }] } })
const boundary = (trigger) => ({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', isMeta: false, level: 'info', compactMetadata: { trigger, preTokens: 167000 }, parentUuid: null })
const SUMMARY =
  'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\n' +
  'Summary:\n1. Primary Request and Intent:\n   The user asked to sort the seed list in [[beds]] and plan the spring beds.\n' +
  '2. Key Technical Concepts:\n   - SUMMARYWORD\n\n' +
  'Please continue the conversation from where we left it off without asking the user any further questions. Continue with the last task that you were asked to work on.'
const summary = (content = SUMMARY) => ({ type: 'user', message: { role: 'user', content }, isVisibleInTranscriptOnly: true, isCompactSummary: true })
const turns = (snap) => (snap?.messages ?? []).map((m) => [m.role, m.source || m.text])

// --- run out of context mid-turn, between two tool calls ---
const MID = '5eed0000-0000-4000-8000-00000000c0a1'
const mid = await write(MID, [
  said('Sort the seed list in [[beds]].'),
  toolUse('t1', 'ls garden'),
  toolResult('t1', 'beds.md'),
  boundary('auto'),
  summary(),
  { type: 'user', isMeta: true, message: { role: 'user', content: '<system-reminder>Called the Read tool on garden/beds.md</system-reminder>' } },
  toolUse('t2', 'cat garden/beds.md'),
  toolResult('t2', '# Beds'),
  answer('Sorted: carrots, then leeks.')
])
const midSnap = await loadThread(MID)
ok('mid-turn: no turn of yours appears, and Claude\'s turn runs straight through', turns(midSnap), [
  ['you', 'Sort the seed list in [[beds]].'],
  ['claude', 'Sorted: carrots, then leeks.']
])
ok('mid-turn: both steps stay on Claude\'s one answer', (midSnap?.messages?.[1]?.blocks ?? []).filter((b) => b.kind === 'tool').map((b) => b.cmd), [
  'ls garden',
  'cat garden/beds.md'
])
ok('mid-turn: what the phone is handed has no summary in it', (midSnap?.messages ?? []).map(phoneMessage).map((m) => [m.role, m.text.includes('being continued')]), [
  ['you', false],
  ['claude', false]
])
ok('mid-turn: ⌘K does not find the summary\'s words', saidIn(mid).includes('SUMMARYWORD'), false)
ok('mid-turn: ⌘K still finds what was said', saidIn(mid).split('\n'), ['Sort the seed list in [[beds]].', 'Sorted: carrots, then leeks.'])
const midRec = await distill(MID, join(sessions, `${MID}.jsonl`), at, 1)
ok('mid-turn: two messages, ending on Claude\'s', [midRec.messageCount, midRec.lastRole], [2, 'claude'])
ok('mid-turn: the link the summary repeats is not counted twice', midRec.mentions, [{ target: 'beds', count: 1 }])
ok('mid-turn: the title is still the opening words', midSnap?.title, 'Sort the seed list in [[beds]].')

// --- run out of context just as you spoke: the summary lands after your turn ---
const START = '5eed0000-0000-4000-8000-00000000c0a2'
await write(START, [
  said('Plan the spring beds.'),
  answer('Leeks go in March.'),
  said('And the carrots?'),
  boundary('auto'),
  // Some versions write the summary as a content array; it is the same line.
  summary([{ type: 'text', text: SUMMARY }])
])
const startRec = await distill(START, join(sessions, `${START}.jsonl`), at, 1)
const startSnap = await loadThread(START)
ok('at the start of a turn: your words, and no summary after them', turns(startSnap), [
  ['you', 'Plan the spring beds.'],
  ['claude', 'Leeks go in March.'],
  ['you', 'And the carrots?']
])
ok('at the start of a turn: waiting on Claude, as it is, with three messages', [startRec.messageCount, startRec.lastRole], [3, 'you'])

// --- `/compact` typed by hand: the command is a turn of yours, the summary is not ---
const HAND = '5eed0000-0000-4000-8000-00000000c0a3'
await write(HAND, [
  said('Hi'),
  answer('Hello.'),
  { type: 'user', message: { role: 'user', content: '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>' } },
  boundary('manual'),
  summary(),
  { type: 'user', message: { role: 'user', content: '<local-command-stdout>Compacted </local-command-stdout>' } },
  said('Where were we?'),
  answer('Sorting the seed list.')
])
const hand = await loadThread(HAND)
ok('a /compact by hand: no summary among the turns', turns(hand).some(([, t]) => t.includes('being continued')), false)
ok('a /compact by hand: the conversation reads as it was', turns(hand).filter(([, t]) => t !== '/compact'), [
  ['you', 'Hi'],
  ['claude', 'Hello.'],
  ['you', 'Where were we?'],
  ['claude', 'Sorting the seed list.']
])

// --- the same words typed or pasted by a person are theirs, and shown ---
const PASTED = '5eed0000-0000-4000-8000-00000000c0a4'
await write(PASTED, [said(SUMMARY), answer('Picking it up from there.')])
const pasted = await loadThread(PASTED)
ok('a handover pasted by hand is still your turn', turns(pasted).map(([r]) => r), ['you', 'claude'])

await rm(sessions, { recursive: true, force: true })
await rm(work, { recursive: true, force: true })
console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
