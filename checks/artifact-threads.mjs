// THE THREADS THAT WROTE AN ARTIFACT, FROM THE INDEX — where a comment on it goes.
//
// A comment sent from an artifact goes to the thread attached to it, else to
// the one that last wrote it, else to a new one. The middle answer is the
// touched-paths index read backwards, which used to answer only for notes:
// `chatsOfNote` looked a path up through the note index, and a page is no
// note. Now any path of the vault is looked up by itself, and `wrote` keeps
// the threads that wrote or edited it — not one that only read it, nor one
// that named it in a shell command — newest first.
//
// Here: four transcripts over one vault — one wrote the page, a later one
// edited it, one only read it, and one wrote a note — and `chatsOfNote` asked
// for the page with and without `wrote`, and for the note, which answers as
// it always did.
//
// Runs main's own `src/main/threadIndex.ts`, bundled for node with a stand-in
// for electron whose userData, and a HOME whose `.claude/projects`, are in a
// temporary directory.
//
//   node checks/artifact-threads.mjs
import { build } from 'esbuild'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const work = await realpath(await mkdtemp(join(tmpdir(), 'lanes-artifact-threads-')))
process.env.HOME = work
const userData = join(work, 'userData')
await mkdir(userData)
globalThis.__userData = userData

let pass = 0
let fail = 0
const same = (name, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`)
  }
}

await build({
  stdin: {
    contents: "export * from './src/main/config.ts'\nexport { chatsOfNote, refresh } from './src/main/threadIndex.ts'\n",
    resolveDir: join(here, '..'),
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: join(work, 'main.mjs'),
  logLevel: 'silent',
  plugins: [
    {
      name: 'electron',
      setup(b) {
        b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'stand-in' }))
        b.onLoad({ filter: /.*/, namespace: 'stand-in' }, () => ({
          contents:
            'export const app = { getPath: () => globalThis.__userData }\n' +
            'export const shell = { trashItem: async () => {}, showItemInFolder() {} }\n' +
            'export const protocol = { registerSchemesAsPrivileged() {}, handle() {} }\n',
          loader: 'js'
        }))
      }
    }
  ]
})

const vault = join(work, 'Vault')
await mkdir(join(vault, 'garden'), { recursive: true })
await writeFile(join(vault, 'garden', 'plan.html'), '<title>Bed plan</title>')
await writeFile(join(vault, 'garden', 'beds.md'), '# Beds\n')
const M = await import(pathToFileURL(join(work, 'main.mjs')).href)
M.setVault(vault)
const sessions = M.projectDirFor(vault)
await mkdir(sessions, { recursive: true })

/** A thread's transcript: a question, and one tool call on one file, on a day. */
let n = 0
const thread = async (id, day, tool, file, extra = {}) => {
  const at = Date.parse(`2026-10-${day}T10:00:00Z`)
  const line = (o, k) =>
    JSON.stringify({ isSidechain: false, sessionId: id, uuid: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, timestamp: new Date(at + k * 1000).toISOString(), ...o })
  const text = [
    line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: `Work on ${file}.` }] } }, 0),
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: `t${n}`, name: tool, input: { file_path: join(vault, file), ...extra } }] } }, 1),
    line({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${n - 1}`, content: 'done' }] } }, 2),
    line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } }, 3)
  ].join('\n')
  await writeFile(join(sessions, `${id}.jsonl`), `${text}\n`)
}
const WROTE = '11111111-1111-4111-8111-111111111111'
const EDITED = '22222222-2222-4222-8222-222222222222'
const READ = '33333333-3333-4333-8333-333333333333'
const NOTE = '44444444-4444-4444-8444-444444444444'
await thread(WROTE, '10', 'Write', 'garden/plan.html', { content: '<title>Bed plan</title>' })
await thread(EDITED, '12', 'Edit', 'garden/plan.html', { old_string: 'a', new_string: 'b' })
await thread(READ, '14', 'Read', 'garden/plan.html')
await thread(NOTE, '13', 'Write', 'garden/beds.md', { content: '# Beds\n' })

await M.refresh()
const ids = (list) => list.map((t) => t.id)
same('the page, by the threads that wrote or edited it, newest first', ids(await M.chatsOfNote('garden/plan.html', [], {}, true)), [EDITED, WROTE])
same('the page, by every thread that touched it, newest first', ids(await M.chatsOfNote('garden/plan.html', [], {})), [READ, EDITED, WROTE])
same('a note, as it always answered', ids(await M.chatsOfNote('garden/beds.md', [], {})), [NOTE])
same('a path nobody touched: nobody', ids(await M.chatsOfNote('garden/other.html', [], {}, true)), [])

await rm(work, { recursive: true, force: true })
console.log(`artifact-threads: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
