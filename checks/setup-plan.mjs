// What first-run setup would write, decided before anything is (src/shared/setup.ts).
//
// The setup window shows this plan on its last screen and main writes exactly
// it, so the plan is where its promises live: nothing the folder already has is
// made again, CLAUDE.md is touched only between its two markers, a lane is
// never added twice, the person's notes come in the language they picked while
// what Claude reads stays English, and every skill names the folders this run
// actually made.
//
//   node --experimental-strip-types checks/setup-plan.mjs
import {
  defaultLayout,
  HELPERS,
  houseRules,
  LAYOUTS,
  mergeSection,
  permissionRules,
  permsFor,
  planSetup,
  folderName,
  NO_ABOUT,
  SECTION_OPEN,
  SECTION_CLOSE
} from '../src/shared/setup.ts'
import { SKILLS, startingSkills, skillText } from '../src/shared/setupSkills.ts'

let failed = 0
const is = (ok, what, got) => {
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `  — got ${JSON.stringify(got)?.slice(0, 400)}`}`)
}

const answers = (over = {}) => ({
  mode: 'new',
  language: 'en',
  safety: 'guarded',
  perms: { helpers: 'ask', web: 'ask', programs: 'ask', delete: 'ask' },
  rules: [],
  ownRules: [],
  claudeSection: true,
  folder: '/tmp/vault',
  layout: defaultLayout('en'),
  projects: [],
  lanesFrom: [],
  about: { ...NO_ABOUT },
  skills: ['get-to-know-me'],
  theme: 'auto',
  highlight: 'yellow',
  textScale: 1,
  lanesUi: false,
  ...over
})
const ctx = (over = {}) => ({
  lang: 'en',
  exists: () => false,
  claudeMd: null,
  lanes: [],
  laneId: (name) => `${name.toLowerCase()}-test`,
  ...over
})
const item = (plan, path) => plan.items.find((i) => i.path === path)
const paths = (plan) => plan.items.map((i) => i.path)

/* ---------- an empty folder, laid out ---------- */
{
  const plan = planSetup(answers({ projects: ['Garden', 'Book'], skills: ['get-to-know-me', 'daily-note'] }), ctx())
  const p = paths(plan)
  for (const want of ['inbox/', 'projects/', 'daily/', 'people/', '_templates/', 'projects/Garden/', 'projects/Book/']) {
    is(p.includes(want), `empty folder: makes ${want}`, p)
  }
  is(p.includes('Start here.md') && plan.open === 'Start here.md', 'empty folder: Start here, and opens on it', plan.open)
  is(p.includes('about-me.md'), 'empty folder: about-me.md', p)
  is(p.includes('_templates/daily.md'), 'empty folder: a daily template', p)
  is(
    p.includes('.claude/skills/get-to-know-me/SKILL.md') && p.includes('.claude/skills/daily-note/SKILL.md'),
    'empty folder: the skills picked',
    p
  )
  is(!p.includes('ui/'), 'no Lanes UI unless asked', p)
  is(p[p.length - 1] === 'CLAUDE.md' && item(plan, 'CLAUDE.md').act === 'make', 'CLAUDE.md last, made', p)
  is(plan.items.every((i) => i.act === 'make' || i.path === 'CLAUDE.md'), 'every item new in an empty folder', plan.items)
  is(
    JSON.stringify(plan.newLanes) ===
      JSON.stringify([
        { id: 'garden-test', name: 'Garden', folder: 'projects/Garden' },
        { id: 'book-test', name: 'Book', folder: 'projects/Book' }
      ]),
    'a lane per project, under projects/',
    plan.newLanes
  )
  is(plan.state.newNoteFolder === 'inbox', 'new notes go to the inbox', plan.state)
  is(plan.state.safety === 'guarded' && plan.state.language === 'en', 'safety and language into state', plan.state)
  const claude = item(plan, 'CLAUDE.md').text
  is(claude.startsWith(SECTION_OPEN) && claude.trimEnd().endsWith(SECTION_CLOSE), 'CLAUDE.md is the section, marked', claude)
  is(claude.includes('@about-me.md'), 'CLAUDE.md imports about-me.md', claude)
  is(claude.includes('`inbox/`') && claude.includes('`daily/YYYY-MM-DD.md`'), 'CLAUDE.md names the folders made', claude)
  const daily = item(plan, '.claude/skills/daily-note/SKILL.md').text
  is(daily.startsWith('---\nname: daily-note\n'), 'a skill starts with its frontmatter', daily.slice(0, 60))
  is(daily.includes('`daily/`') && daily.includes('_templates/daily.md'), 'the daily skill names daily/ and its template', daily)
}

/* ---------- nothing the folder has is made again ---------- */
{
  const have = new Set(['inbox', 'projects', 'about-me.md', '.claude/skills/get-to-know-me/SKILL.md', 'Start here.md'])
  const plan = planSetup(answers(), ctx({ exists: (rel) => have.has(rel) }))
  for (const p of have) is(item(plan, p.endsWith('.md') ? p : `${p}/`)?.act === 'keep', `kept as it is: ${p}`, item(plan, p))
  is(item(plan, 'daily/').act === 'make', 'what is missing is still made', item(plan, 'daily/'))
}

/* ---------- CLAUDE.md: only between the markers ---------- */
{
  const own = '# My rules\n\nKeep answers short.\n'
  const once = mergeSection(own, 'ONE')
  is(once.startsWith(own.trimEnd()) && once.includes(`${SECTION_OPEN}\nONE\n${SECTION_CLOSE}`), 'appended after the person’s own words', once)
  const twice = mergeSection(`${once}\n## Later\n\nMine too.\n`, 'TWO')
  is(
    twice.includes('Keep answers short.') && twice.includes('Mine too.') && twice.includes('TWO') && !twice.includes('ONE'),
    'run again: the section replaced, everything around it kept',
    twice
  )
  is(twice.split(SECTION_OPEN).length === 2, 'run again: one section, not two', twice)
  const broken = `${own}${SECTION_OPEN}\nhalf\n`
  const fixed = mergeSection(broken, 'NEW')
  is(fixed.startsWith(broken.trimEnd()) && fixed.includes('NEW'), 'an opening marker alone: appended to, never cut', fixed)
  is(mergeSection(null, 'X') === `${SECTION_OPEN}\nX\n${SECTION_CLOSE}\n`, 'no CLAUDE.md: the section alone', mergeSection(null, 'X'))
  const plan = planSetup(answers(), ctx({ claudeMd: own }))
  is(item(plan, 'CLAUDE.md').act === 'section' && item(plan, 'CLAUDE.md').text.startsWith(own.trimEnd()), 'plan: a section added to the person’s CLAUDE.md', item(plan, 'CLAUDE.md'))
}

/* ---------- lanes: never twice ---------- */
{
  const lanes = [{ id: 'garden-a1b2', name: 'Garden', folder: 'allotment' }, { id: 'r', name: 'Reading', folder: 'reading' }]
  const plan = planSetup(
    answers({ layout: [], projects: ['Garden', 'Kitchen', 'Kitchen'], lanesFrom: ['reading', 'links', 'Links'] }),
    ctx({ lanes })
  )
  const names = plan.newLanes.map((l) => l.name)
  is(!names.includes('Garden'), 'a name a lane has already: not added', names)
  is(names.filter((n) => n === 'Kitchen').length === 1, 'a project typed twice: one lane', names)
  is(!names.includes('reading'), 'a folder a lane has already: not added', names)
  is(names.filter((n) => n.toLowerCase() === 'links').length === 1, 'a folder picked twice, case aside: one lane', names)
  is(plan.newLanes.find((l) => l.name === 'Kitchen')?.folder === 'Kitchen', 'no layout: a project folder at the top', plan.newLanes)
  is(!paths(plan).includes('Start here.md') && plan.open === 'about-me.md', 'a folder with notes: no Start here, opens about-me.md', plan.open)
  is(plan.state.newNoteFolder === undefined, 'a folder with notes: where new notes go is left alone', plan.state)
}

/* ---------- names: one folder each ---------- */
is(folderName('a/b\\c:d') === 'a-b-c-d', 'separators in a name become dashes', folderName('a/b\\c:d'))
is(folderName('  ..hidden') === 'hidden', 'no hidden folder from a name', folderName('  ..hidden'))
is(folderName('   ') === '', 'a blank name is no folder', folderName('   '))
{
  const plan = planSetup(answers({ projects: ['../escape', 'ok'] }), ctx())
  is(paths(plan).every((p) => !p.includes('..')), 'no path climbs out of the folder', paths(plan))
  is(planSetup(answers({ projects: ['a', 'b', 'c', 'd'] }), ctx()).newLanes.length === 3, 'three projects at most', null)
}

/* ---------- German: the person’s notes in German, Claude’s in English ---------- */
{
  const a = answers({
    language: 'de',
    layout: defaultLayout('de'),
    projects: ['Garten'],
    skills: SKILLS.map((s) => s.id),
    lanesUi: true,
    about: { ...NO_ABOUT, name: 'Ada', replyIn: 'de' }
  })
  const plan = planSetup(a, ctx({ lang: 'de' }))
  const p = paths(plan)
  for (const want of ['Eingang/', 'Projekte/', 'Tagesnotizen/', 'Personen/', '_templates/', 'Projekte/Garten/', 'Hier anfangen.md']) {
    is(p.includes(want), `German: ${want}`, p)
  }
  is(item(plan, 'about-me.md').text.startsWith('# Über mich'), 'German: about-me.md in German, same file name', item(plan, 'about-me.md').text.slice(0, 40))
  is(item(plan, 'about-me.md').text.includes('immer auf Deutsch'), 'German: reply language said', item(plan, 'about-me.md').text)
  is(item(plan, '_templates/daily.md').text.startsWith('# Tagesnotiz'), 'German: daily template in German', null)
  is(item(plan, 'Hier anfangen.md').text.includes('`Eingang/`'), 'German: Start here names Eingang/', null)
  const claude = item(plan, 'CLAUDE.md').text
  is(claude.includes('## This folder') && claude.includes('`Eingang/`') && claude.includes('## Pages use Lanes UI'), 'German: CLAUDE.md in English, with the German folder names', claude)
  is(p.includes('ui/'), 'Lanes UI when asked', p)
  const skills = plan.items.filter((i) => i.kind === 'skill')
  is(skills.length === SKILLS.length, 'every skill picked is written', skills.map((s) => s.path))
  is(skills.every((s) => /^---\nname: [a-z-]+\ndescription: /.test(s.text) && s.text.includes('Answer in the language I write in.')), 'every skill: frontmatter, and answers in the language written', null)
  is(skills.every((s) => !/[äöüß]/.test(s.text)), 'skills stay English', skills.find((s) => /[äöüß]/.test(s.text))?.path)
  is(item(plan, '.claude/skills/daily-note/SKILL.md').text.includes('`Tagesnotizen/`'), 'German: the daily skill names Tagesnotizen/', null)
  is(item(plan, '.claude/skills/inbox-sort/SKILL.md').text.includes('`Eingang/`'), 'German: inbox-sort names Eingang/', null)
  is(item(plan, '.claude/skills/make-page/SKILL.md').text.includes('ui/README.md'), 'make-page follows Lanes UI when it is there', null)
  is(!skills.some((s) => /artifact/i.test(s.text)), 'no skill says “artifact”', skills.find((s) => /artifact/i.test(s.text))?.path)
}

/* ---------- what Claude may do: rules in Claude Code's own permission file ---------- */
{
  is(JSON.stringify(permsFor('standard')) === JSON.stringify({ helpers: 'free', web: 'ask', programs: 'ask', delete: 'ask' }), 'Notes freely: helpers free, the rest asks', permsFor('standard'))
  is(permsFor('guarded').helpers === 'ask' && permsFor('autonomous').delete === 'free', 'Ask me first asks for helpers; Full trust frees deleting', [permsFor('guarded'), permsFor('autonomous')])
  const std = permissionRules(permsFor('standard'), 'standard')
  is(JSON.stringify(std.allow) === JSON.stringify(HELPERS) && !std.ask.length && !std.deny.length, 'Notes freely: only the helpers allowed', std)
  is(HELPERS.every((r) => /^Bash\((ls|wc|date|mdfind|mdls|file|stat|du)( \*)?\)$/.test(r)), 'helpers only look: no rm, no find -delete, no sh', HELPERS)
  const g = permissionRules(permsFor('guarded'), 'guarded')
  is(!g.allow.length && !g.ask.length && !g.deny.length, 'Ask me first: no rules at all', g)
  const web = permissionRules({ ...permsFor('standard'), web: 'free' }, 'standard')
  is(web.allow.includes('WebSearch') && web.allow.includes('WebFetch(domain:*)'), 'web free: searching and fetching allowed', web)
  const prog = permissionRules({ ...permsFor('standard'), programs: 'free' }, 'standard')
  is(prog.allow.includes('Bash') && !prog.allow.some((r) => HELPERS.includes(r)), 'programs free: every command, helpers need no rule of their own', prog)
  is(prog.ask.includes('Bash(rm *)'), 'programs free, deleting asks: a delete still asks', prog)
  const never = permissionRules({ ...permsFor('standard'), delete: 'never' }, 'standard')
  is(never.deny.includes('Bash(rm *)') && never.deny.includes('Bash(rmdir *)'), 'deleting never: denied', never)
  const auto = permissionRules(permsFor('autonomous'), 'autonomous')
  is(!auto.allow.length && !auto.deny.length, 'Full trust: the mode settles it, no rules', auto)

  const plan = planSetup(answers({ safety: 'standard', perms: permsFor('standard') }), ctx())
  const s = item(plan, '.claude/settings.json')
  is(s && s.kind === 'settings' && s.act === 'make' && JSON.parse(s.text).permissions.allow.length === HELPERS.length, 'a new vault gets .claude/settings.json with the helpers', s)
  const had = JSON.stringify({ permissions: { allow: ['Bash(git *)'] }, model: 'opus' })
  const merged = planSetup(answers({ safety: 'standard', perms: permsFor('standard') }), ctx({ settingsJson: had }))
  const m = JSON.parse(item(merged, '.claude/settings.json').text)
  is(item(merged, '.claude/settings.json').act === 'rules' && m.model === 'opus' && m.permissions.allow[0] === 'Bash(git *)' && m.permissions.allow.includes('Bash(wc *)'), 'a settings file there already: its own rules and keys kept, the helpers added', m)
  const none = planSetup(answers(), ctx())
  is(!item(none, '.claude/settings.json'), 'nothing to settle: no settings file', paths(none))
}

/* ---------- house rules and the layouts ---------- */
{
  const plan = planSetup(answers({ rules: ['keep', 'cite', 'inbox', 'archive', 'log'], ownRules: ['Dates as 16 Dec 2026'], layout: defaultLayout('en', 'simple') }), ctx())
  const p = paths(plan)
  is(p.includes('archive/'), 'Never delete: an archive folder, though the layout had none', p)
  is(p.includes('log.md') && item(plan, 'log.md').text.startsWith('# Log'), 'Keep a log: log.md made', p)
  const claude = item(plan, 'CLAUDE.md').text
  is(claude.includes('## House rules') && claude.includes('Move things to `archive/` instead') && claude.includes('New notes go to `inbox/`'), 'house rules name the folders made', claude)
  is(claude.includes('- Dates as 16 Dec 2026'), 'a rule of their own, as written', claude)
  is(!claude.includes('[[links]]'), 'a rule left off stays out', claude)
  is(item(plan, 'Start here.md').text.includes('## How it works') && item(plan, 'Start here.md').text.includes('`sources/`'), 'Start here explains the wiki idea and names sources/', null)
  const de = houseRules('de', ['archive'], [], { inbox: 'Eingang', projects: null, daily: null, people: null, templates: null, archive: 'Archiv' })
  is(de[0] === 'Lösch nie etwas. Verschieb es stattdessen nach `Archiv/`.', 'German house rules, in German', de)
  is(LAYOUTS.research.includes('topics') && LAYOUTS.simple.includes('notes'), 'three layouts to start from', LAYOUTS)
}

/* ---------- a vault the person has: the quick check ---------- */
{
  const look = ctx({ exists: (rel) => ['CLAUDE.md', 'about-me.md', 'Notes'].includes(rel), claudeMd: '# Mine\n\nBe brief.\n' })
  const plan = planSetup(answers({ mode: 'existing', layout: [], claudeSection: false, skills: ['get-to-know-me'], safety: 'standard', perms: permsFor('standard') }), look)
  const p = paths(plan)
  is(JSON.stringify(p) === JSON.stringify(['.claude/skills/get-to-know-me/SKILL.md', '.claude/settings.json']), 'existing vault: only the interview and the permission file', p)
  is(plan.open === null, 'existing vault: opens on nothing new', plan.open)
  const sec = planSetup(answers({ mode: 'existing', layout: [], claudeSection: true, skills: [] }), look)
  is(item(sec, 'CLAUDE.md')?.act === 'section' && item(sec, 'CLAUDE.md').text.startsWith('# Mine'), 'existing vault, section ticked: added between markers, their words first', item(sec, 'CLAUDE.md'))
  const said = planSetup(answers({ mode: 'existing', layout: [], claudeSection: false, skills: [], about: { ...NO_ABOUT, name: 'Ada' } }), ctx())
  is(paths(said).includes('about-me.md'), 'existing vault: about-me only when something was said', paths(said))
}

/* ---------- the wiki routines ---------- */
{
  const where = { inbox: 'inbox', projects: null, daily: null, people: null, templates: null, sources: 'sources', archive: 'archive' }
  const add = skillText('add-source', { where, lanesUi: false })
  is(/^---\nname: add-source\n/.test(add) && add.includes('`sources/`') && add.includes('Never change it afterwards'), 'add-source files into sources/ and keeps the source as it came', add)
  const tidy = skillText('tidy-up', { where, lanesUi: false })
  is(tidy.includes('Change nothing yet') && tidy.includes('`archive/`') && tidy.includes('never delete'), 'tidy-up suggests first, archives instead of deleting', tidy)
  is(JSON.stringify(startingSkills([])) === '["get-to-know-me","add-source","tidy-up"]', 'nothing said: the interview and the two wiki routines', startingSkills([]))
}

/* ---------- skills: what is ticked to start with ---------- */
{
  const s = startingSkills(['journal'])
  is(s.includes('daily-note') && s.includes('weekly-review') && !s.includes('make-page'), 'a journal: daily note and weekly review', s)
  const none = skillText('make-page', { where: { inbox: null, projects: null, daily: null, people: null, templates: null }, lanesUi: false })
  is(none.includes('If there is a `ui/README.md`') && none.includes('no outside requests'), 'make-page without Lanes UI: plain pages, Lanes UI only if one is added later', none)
}

console.log(failed ? `\n${failed} failed` : '\nall passed')
process.exit(failed ? 1 : 0)
