// CHECK FOR UPDATES: THE BRANCH'S UPSTREAM, FETCHED INTO FOLLOW'S OWN CLONE.
//
// `bash build/follow.sh check` is what Settings' *Check for updates* runs
// (src/main/update.ts). A clone of Lanes from GitHub follows `main`, whose
// upstream is origin/main; `check` fetches that into follow's own clone —
// never into your checkout — and when it is newer than the branch, builds it
// and leaves it ready, as a pass does, for Lanes to offer. It says what it
// found in one line, for the app to show. This runs it, for real, against a
// throwaway clone of a throwaway "GitHub" (a bare repository), and holds it to
// what it says:
//
//   - not following, it fails, and says how to turn following on;
//   - nothing new upstream: "up to date", and nothing is built;
//   - upstream ahead: it says how many commits, builds the upstream's tip, and
//     ready.json offers it, with its commits; your checkout is untouched — its
//     branch, its files, and its own picture of origin are where they were;
//   - asked again before you pull: that build is ready already, not rebuilt;
//   - a pass after that — the hook, as the branch moves — builds whichever of
//     the two is newer while one leads on from the other: your pull catching
//     up builds nothing again, a commit of your own on top is built;
//   - when the two have parted it fetches, says so, and builds nothing; a pass
//     then builds the branch's own;
//   - a branch with no upstream says its updates are the commits made to it,
//     and builds nothing; an upstream that cannot be reached fails, saying so;
//   - `on` another branch forgets what was fetched for the last.
//
// pack.sh, npm and the notification are stand-ins, as in follow.mjs: nothing
// is built or installed, and HOME is a folder of the check's own.
//
// Red before: follow.sh had no `check`.
//
//   node checks/follow-check.mjs
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(process.argv[2] ?? join(here, '..'))
const script = join(root, 'build/follow.sh')

let pass = 0
let fail = 0
const ok = (name, good, detail = '') => {
  if (good) pass += 1
  else {
    fail += 1
    console.log(`  FAIL ${name}${detail ? `\n       ${detail}` : ''}`)
  }
}

const box = realpathSync(mkdtempSync(join(tmpdir(), 'lanes-follow-check-')))
const github = join(box, 'github.git')
const seed = join(box, 'seed')
const repo = join(box, 'clone')
const other = join(box, 'someone-else')
const state = join(box, 'state')
const builds = join(box, 'builds')
const stub = join(box, 'stubs')
const bin = join(box, 'bin')
for (const d of [seed, stub, bin, join(box, 'home')]) mkdirSync(d, { recursive: true })
writeFileSync(join(box, 'gitconfig'), '')

const exe = (p, body) => {
  writeFileSync(p, body)
  chmodSync(p, 0o755)
}
// pack.sh's stand-in: says which commit it was handed, and makes the bundle.
exe(
  join(stub, 'pack.sh'),
  `#!/bin/bash
printf '%s\\n' "$(git rev-parse HEAD)" >>"$STUB/calls"
mkdir -p "$LANES_BUILD_DIR/mac-arm64/Lanes.app/Contents/MacOS"
`
)
exe(join(stub, 'notify.sh'), `#!/bin/bash\nprintf '%s\\n' "$1" >>"$STUB/notes"\n`)
exe(join(bin, 'npm'), `#!/bin/bash\nmkdir -p node_modules\n`)

const base = {
  PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`,
  HOME: join(box, 'home'),
  STUB: stub,
  LANES_FOLLOW_HOME: state,
  LANES_FOLLOW_BUILDS: builds,
  LANES_FOLLOW_LOG: join(box, 'follow.log'),
  LANES_FOLLOW_PACK: join(stub, 'pack.sh'),
  LANES_FOLLOW_NOTIFY: join(stub, 'notify.sh'),
  LANES_FOLLOW_TARGET: join(box, 'Applications', 'Lanes.app'),
  LANES_FOLLOW_INLINE: '1',
  GIT_CONFIG_GLOBAL: join(box, 'gitconfig'),
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Check',
  GIT_AUTHOR_EMAIL: 'check@example.invalid',
  GIT_COMMITTER_NAME: 'Check',
  GIT_COMMITTER_EMAIL: 'check@example.invalid'
}
const run = (cmd, args, cwd = repo) => spawnSync(cmd, args, { cwd, env: base, encoding: 'utf8' })
const git = (cwd, ...args) => run('git', args, cwd)
const sha = (cwd, ref = 'HEAD') => git(cwd, 'rev-parse', ref).stdout.trim()
const lines = (f) => (existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean) : [])
const calls = () => lines(join(stub, 'calls'))
const ready = () => (existsSync(join(state, 'ready.json')) ? JSON.parse(readFileSync(join(state, 'ready.json'), 'utf8')) : null)
const commit = (cwd, file, text, msg) => {
  writeFileSync(join(cwd, file), text)
  git(cwd, 'add', file)
  return git(cwd, 'commit', '-q', '-m', msg)
}
const follow = (...args) => {
  const r = run('bash', ['build/follow.sh', ...args])
  return { status: r.status, out: `${r.stdout}${r.stderr}`.trim() }
}
// Everything about the checkout `check` must leave alone.
const checkout = () => ({
  main: sha(repo, 'refs/heads/main'),
  origin: sha(repo, 'refs/remotes/origin/main'),
  files: git(repo, 'status', '--porcelain').stdout,
  notes: readFileSync(join(repo, 'notes.txt'), 'utf8')
})

/* ---------- "GitHub", and a clone of it following main ---------- */

git(seed, 'init', '-q', '-b', 'main')
mkdirSync(join(seed, 'build'), { recursive: true })
copyFileSync(script, join(seed, 'build/follow.sh'))
writeFileSync(join(seed, 'package-lock.json'), '{"v":1}\n')
git(seed, 'add', '-A')
commit(seed, 'notes.txt', 'one\n', 'Lanes: one')
git(box, 'clone', '-q', '--bare', seed, github)
git(box, 'clone', '-q', github, repo)
git(box, 'clone', '-q', github, other)

{
  const r = follow('check')
  ok('not following: `check` fails', r.status !== 0, r.out)
  ok('…and says how to turn following on', /npm run follow -- on main/.test(r.out), r.out)
}

const on = follow('on', 'main')
ok('`on main` follows the clone', on.status === 0, on.out)
ok('…and builds its main', calls().at(-1) === sha(repo), calls().join(' | '))

/* ---------- nothing new ---------- */

{
  const before = calls().length
  const r = follow('check')
  ok('nothing new upstream: `check` succeeds', r.status === 0, r.out)
  ok('…and says it is up to date', /up to date/i.test(r.out), r.out)
  ok('…and builds nothing', calls().length === before, calls().join(' | '))
}

/* ---------- upstream ahead ---------- */

commit(other, 'notes.txt', 'two\n', 'Lanes: two')
commit(other, 'notes.txt', 'three\n', 'Lanes: three')
git(other, 'push', '-q', 'origin', 'main')
const upstream = sha(other)
{
  const was = checkout()
  const before = calls().length
  const r = follow('check')
  ok('upstream ahead: `check` succeeds', r.status === 0, r.out)
  ok('…says how many new commits, and where', /\b2 new commits\b/.test(r.out) && r.out.includes('origin/main'), r.out)
  ok('…and that Lanes will say Update ready', /Update ready/.test(r.out), r.out)
  ok("…builds the upstream's tip", calls().length === before + 1 && calls().at(-1) === upstream, calls().join(' | '))
  const offered = ready()
  ok('…and offers it, with its commits', offered?.commit === upstream && offered?.log?.[0]?.subject === 'Lanes: three' && offered?.log?.[1]?.subject === 'Lanes: two', JSON.stringify(offered))
  ok('your checkout is untouched: its branch, its files, its picture of origin', JSON.stringify(checkout()) === JSON.stringify(was), JSON.stringify([was, checkout()]))
}
{
  const before = calls().length
  const r = follow('check')
  ok('asked again: it is ready already, and said so', r.status === 0 && /ready/i.test(r.out) && calls().length === before, `${r.out} | ${calls().join(' | ')}`)
}

/* ---------- the passes after it ---------- */

{
  const before = calls().length
  git(repo, 'pull', '-q', '--ff-only')
  ok('your pull catching up builds nothing again', sha(repo) === upstream && calls().length === before && ready()?.commit === upstream, calls().join(' | '))
  commit(repo, 'notes.txt', 'mine\n', 'Lanes: mine')
  ok('a commit of your own on top is built', calls().length === before + 1 && calls().at(-1) === sha(repo) && ready()?.commit === sha(repo), calls().join(' | '))
}

/* ---------- parted ---------- */

commit(other, 'notes.txt', 'theirs\n', 'Lanes: theirs')
git(other, 'push', '-q', 'origin', 'main')
{
  const before = calls().length
  const r = follow('check')
  ok('parted: `check` succeeds, and says they have parted', r.status === 0 && /parted/.test(r.out), r.out)
  ok('…and builds nothing', calls().length === before && ready()?.commit === sha(repo), calls().join(' | '))
  commit(repo, 'notes.txt', 'mine again\n', 'Lanes: mine again')
  ok("a pass then builds the branch's own", calls().length === before + 1 && calls().at(-1) === sha(repo), calls().join(' | '))
}

/* ---------- no upstream, and none to reach ---------- */

{
  const url = git(repo, 'remote', 'get-url', 'origin').stdout.trim()
  git(repo, 'remote', 'set-url', 'origin', join(box, 'nowhere.git'))
  const before = calls().length
  const r = follow('check')
  ok('an upstream that cannot be reached: `check` fails', r.status !== 0, r.out)
  ok('…saying it could not reach origin/main', /could not reach origin\/main/i.test(r.out), r.out)
  ok('…and builds nothing', calls().length === before, calls().join(' | '))
  git(repo, 'remote', 'set-url', 'origin', url)
}
{
  git(repo, 'branch', '-q', 'solo')
  const on2 = follow('on', 'solo')
  const left = git(join(state, 'src'), 'for-each-ref', '--format=%(refname)', 'refs/remotes/upstream').stdout.trim()
  ok('`on` another branch forgets what was fetched for the last', on2.status === 0 && left === '', left)
  const before = calls().length
  const r = follow('check')
  ok('a branch with no upstream: `check` succeeds', r.status === 0, r.out)
  ok('…and says its updates are the commits made to it', /no upstream/.test(r.out), r.out)
  ok('…and builds nothing', calls().length === before, calls().join(' | '))
}

follow('off')
spawnSync('pkill', ['-f', box])
rmSync(box, { recursive: true, force: true })
console.log(`${pass} pass, ${fail} fail`)
process.exit(fail ? 1 : 0)
