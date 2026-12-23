// What checks/setup.js's run of first-run setup left on disk — exactly what its
// Ready screen listed, and nothing it left out.
//
//   node checks/setup-files.mjs <vault>
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const vault = process.argv[2]
let failed = 0
const is = (ok, what, got) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `  — got ${JSON.stringify(got)?.slice(0, 300)}`}`)
}
const at = (rel) => join(vault, rel)
const read = (rel) => (existsSync(at(rel)) ? readFileSync(at(rel), 'utf8') : null)
const dir = (rel) => existsSync(at(rel)) && statSync(at(rel)).isDirectory()

for (const d of ['inbox', 'projects', 'people', 'meetings', 'sources', 'daily', '_templates', 'projects/Garden', 'projects/Book', 'ui', 'ui/fonts', '.claude/skills']) {
  is(dir(d), `folder ${d}/`, null)
}
is(!existsSync(at('archive')) && !existsSync(at('log.md')), 'Never delete and Keep a log off: no archive/, no log.md', readdirSync(vault))
const top = readdirSync(vault).sort()
const want = ['.claude', 'CLAUDE.md', 'Start here.md', '_templates', 'about-me.md', 'daily', 'inbox', 'meetings', 'people', 'projects', 'sources', 'ui']
// The app's own folder may be there too, made by Lanes itself rather than setup.
is(JSON.stringify(top.filter((n) => n !== '.lanes')) === JSON.stringify(want), 'nothing at the top but what the plan listed', top)
const skills = readdirSync(at('.claude/skills')).sort()
is(
  JSON.stringify(skills) === JSON.stringify(['add-source', 'daily-note', 'get-to-know-me', 'inbox-sort', 'make-page', 'meeting-notes', 'tidy-up']),
  'the routines picked and the interview, and only those',
  skills
)
let settings = null
try {
  settings = JSON.parse(read('.claude/settings.json') ?? 'null')
} catch {}
const allow = settings?.permissions?.allow ?? []
const deny = settings?.permissions?.deny ?? []
is(allow.includes('Bash(wc *)') && allow.includes('WebSearch') && allow.includes('WebFetch(domain:*)') && !allow.includes('Bash'), '.claude/settings.json: helpers and the web allowed, not every command', settings)
is(deny.includes('Bash(rm *)') && deny.includes('Bash(rmdir *)'), '.claude/settings.json: deleting never', settings)
is((read('.claude/skills/add-source/SKILL.md') ?? '').includes('`sources/`'), 'add-source names sources/', null)
for (const s of skills) {
  const text = read(`.claude/skills/${s}/SKILL.md`) ?? ''
  is(text.startsWith(`---\nname: ${s}\n`), `${s}: frontmatter`, text.slice(0, 40))
}
is((read('.claude/skills/daily-note/SKILL.md') ?? '').includes('`daily/`'), 'daily-note names daily/', null)
is((read('.claude/skills/make-page/SKILL.md') ?? '').includes('Read `ui/README.md` first'), 'make-page follows Lanes UI', null)
const claude = read('CLAUDE.md') ?? ''
is(claude.startsWith('<!-- lanes:setup') && claude.trimEnd().endsWith('<!-- /lanes:setup -->'), 'CLAUDE.md: the section, marked', claude.slice(0, 80))
is(claude.includes('@about-me.md') && claude.includes('`inbox/`') && claude.includes('`sources/`') && !claude.includes('archive'), 'CLAUDE.md: about-me imported, the folders made', claude)
is(claude.includes('## House rules') && claude.includes('- Dates as 16 Dec 2026') && !claude.includes('[[links]]'), 'CLAUDE.md: the house rules picked, and their own', claude)
is(claude.includes('## Pages use Lanes UI'), 'CLAUDE.md: Lanes UI said', null)
is((read('about-me.md') ?? '').includes('**What I do:** Gardener, writing a book on the side'), 'about-me.md: what was typed', read('about-me.md'))
is((read('_templates/daily.md') ?? '').startsWith('# Daily note'), 'the daily template', read('_templates/daily.md'))
is((read('Start here.md') ?? '').includes('`projects/`') && (read('Start here.md') ?? '').includes('## How it works') && !(read('Start here.md') ?? '').includes('`archive/`'), 'Start here: how it works, and the folders made', null)
is(existsSync(at('ui/lanes-ui.css')) && existsSync(at('ui/lanes-ui.js')) && existsSync(at('ui/fonts/unbounded.woff2')) && existsSync(at('ui/README.md')), 'Lanes UI copied whole', readdirSync(at('ui')))
// The shipped copy holds no one's own pages: its examples are made up.
const ui = ['ui/README.md', 'ui/lanes-ui.js', ...readdirSync(at('ui/templates')).map((f) => `ui/templates/${f}`)].map(read).join('\n')
// The owner's own words, where this Mac keeps the list scripts/denylist.mjs
// reads, are named nowhere in it (the list itself stays off the repo).
const LIST = process.env.LANES_DENYLIST ?? join(homedir(), '.config', 'lanes', 'denylist.txt')
const terms = existsSync(LIST)
  ? readFileSync(LIST, 'utf8').split('\n').map((t) => t.replace(/\r$/, '')).filter((t) => t.trim() && !t.startsWith('#'))
  : []
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const hit = terms.find((t) =>
  (t.length < 6 ? new RegExp(`(?<![\\p{L}\\p{N}_])${esc(t)}(?![\\p{L}\\p{N}_])`, 'iu') : new RegExp(esc(t), 'iu')).test(ui)
)
is(!hit, 'Lanes UI ships no personal examples', hit ? 'a term on the denylist' : null)
is(!/https?:\/\/(?!www\.w3\.org)/.test(ui), 'Lanes UI makes no outside requests', ui.match(/https?:\/\/[^\s'")]+/)?.[0])

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
