import type { AppState, HighlightId, LaneDef, SafetyId, ThemeId } from './types'
import type { Lang, LanguageId } from './i18n.ts'
import { slug } from './lanes.ts'
import { SKILLS, skillText, type SkillId, type Where } from './setupSkills.ts'
import { hasRules, mergeRules, type RuleSet } from './claudeSettings.ts'
import { aboutMeNote, claudeSection, startHereNote } from './setupTexts.ts'

/**
 * FIRST-RUN SETUP, AS DATA.
 *
 * The setup window asks, and asks again on Back, and writes nothing until its
 * last screen. Everything it would write is decided here, by one pure
 * function (`planSetup`) over the answers and what the folder already holds:
 * the same list the last screen shows is the list main writes. Nothing in a
 * plan is ever written over — a file that is there is kept, and is said to be
 * kept — with one exception that is a merge rather than a write: CLAUDE.md
 * gets one section between `SECTION_OPEN` and `SECTION_CLOSE`, and a second
 * run replaces only what is between them.
 *
 * checks/setup-plan.mjs holds all of it in node.
 */

/** What the Claude Code CLI says of itself: signed in, installed but not, not there, or no answer. */
export type AuthLook = { loggedIn: boolean; method: string } | 'missing' | null

/** A folder, as the setup window shows it. Read by main; nothing in it is a promise about later. */
export interface FolderLook {
  path: string
  /** The path for the eye: under the home folder as `~/…`. */
  shown: string
  name: string
  /** Markdown notes anywhere in it, hidden folders aside. */
  notes: number
  /** Its top-level folders, hidden ones aside, by name. */
  folders: string[]
  /** Nothing in it but hidden files. */
  empty: boolean
  claudeMd: boolean
  /** A `ui/` at its root — Lanes UI, or something else of that name: either way it is kept. */
  ui: boolean
  aboutMe: boolean
  startHere: boolean
  /** Its skills, by folder name under `.claude/skills/`. */
  skills: string[]
  /** Pictures and PDFs anywhere in it, counted like the notes. */
  media: number
  /** Obsidian's settings folder, `.obsidian/`, is there (Lanes leaves it alone). */
  obsidian: boolean
  /** Claude Code's permission file, `.claude/settings.json`, is there. */
  settings: boolean
}

/** A vault Lanes found on this Mac, for the existing-vault screen. */
export interface FoundVault {
  path: string
  shown: string
  name: string
  notes: number
  /** Which app it looks made by, as far as a folder can tell. */
  app: 'obsidian' | 'claude' | 'markdown'
  /** Where it sits: this Mac, iCloud Drive, Dropbox or another cloud folder. */
  where: 'mac' | 'icloud' | 'dropbox' | 'cloud'
}

/** What the window learns from main before the first screen. */
export interface SetupInfo {
  systemLang: Lang
  language: LanguageId
  /** Run again from the Help menu: the folder is the one Lanes has, and its screen is skipped. */
  again: boolean
  folder: FolderLook | null
  /** The settings the window starts from: a new install's, or the person's own on a second run. */
  start: Pick<AppState, 'safety' | 'theme' | 'highlight' | 'textScale'>
  /** Lanes the person has, so a second run offers only new ones. */
  lanes: LaneDef[]
}

/** The starter folders, by what they are for. Templates keep the one name Lanes knows. */
export type FolderRole =
  | 'inbox'
  | 'projects'
  | 'daily'
  | 'people'
  | 'templates'
  | 'notes'
  | 'sources'
  | 'meetings'
  | 'archive'
  | 'topics'
  | 'writing'
export const ROLES: readonly FolderRole[] = ['inbox', 'projects', 'daily', 'people', 'templates', 'notes', 'sources', 'meetings', 'archive', 'topics', 'writing']

/**
 * Three ways to start a vault, as the House rules screen offers them. Each is
 * only where it begins: every folder can be ticked off or renamed, and the
 * templates folder is offered with all of them.
 */
export type LayoutId = 'simple' | 'projects' | 'research'
export const LAYOUTS: Record<LayoutId, readonly FolderRole[]> = {
  simple: ['inbox', 'notes', 'sources', 'templates'],
  projects: ['inbox', 'projects', 'people', 'meetings', 'sources', 'daily', 'templates'],
  research: ['inbox', 'sources', 'topics', 'writing', 'daily', 'templates']
}

export interface LayoutFolder {
  role: FolderRole
  name: string
  on: boolean
}

/** The starter names in each language. `_templates` is the convention Lanes reads (threadIndex.ts), so it is the same in both. */
export const DEFAULT_NAMES: Record<Lang, Record<FolderRole, string>> = {
  en: {
    inbox: 'inbox',
    projects: 'projects',
    daily: 'daily',
    people: 'people',
    templates: '_templates',
    notes: 'notes',
    sources: 'sources',
    meetings: 'meetings',
    archive: 'archive',
    topics: 'topics',
    writing: 'writing'
  },
  de: {
    inbox: 'Eingang',
    projects: 'Projekte',
    daily: 'Tagesnotizen',
    people: 'Personen',
    templates: '_templates',
    notes: 'Notizen',
    sources: 'Quellen',
    meetings: 'Meetings',
    archive: 'Archiv',
    topics: 'Themen',
    writing: 'Schreiben'
  }
}

/** The folders a layout starts with, every one ticked, plus Archive when a rule wants it. */
export function defaultLayout(lang: Lang, id: LayoutId = 'projects'): LayoutFolder[] {
  return LAYOUTS[id].map((role) => ({ role, name: DEFAULT_NAMES[lang][role], on: true }))
}

/** What someone will use Lanes for, as the About-you chips offer it. */
export const USES = ['projects', 'research', 'writing', 'meetings', 'journal', 'studies', 'ideas', 'pages', 'tech'] as const
export type UseId = (typeof USES)[number]

export interface About {
  name: string
  work: string
  uses: UseId[]
  /** How long Claude's answers should be, or nothing said. */
  length: 'short' | 'thorough' | ''
  /** Which language Claude answers in: the one written in, or always one. */
  replyIn: 'mine' | 'en' | 'de'
  always: string
}

export const NO_ABOUT: About = { name: '', work: '', uses: [], length: '', replyIn: 'mine', always: '' }

/**
 * HOUSE RULES: plain sentences for the setup's section of CLAUDE.md, the note
 * Claude reads first in every thread. Written in the language picked, since
 * they are the person's own rules to read and change.
 */
export type RuleId = 'keep' | 'link' | 'cite' | 'inbox' | 'archive' | 'log'
export const RULES: readonly RuleId[] = ['keep', 'link', 'cite', 'inbox', 'archive', 'log']
export const DEFAULT_RULES: readonly RuleId[] = ['keep', 'link', 'cite', 'inbox', 'archive']

/**
 * PERMISSIONS, row by row. Reading notes and Claude Code's own read-only
 * helpers (list files, count words) never ask; editing notes follows the
 * safety (Guarded asks, Standard and Autonomous do not). The three rows here
 * are the ones a rule in `.claude/settings.json` can move (`permissionRules`).
 */
export type Perm = 'free' | 'ask' | 'never'
/**
 * The Permissions screen's rows that a rule in `.claude/settings.json` can
 * settle. Reading and editing notes follow the safety itself (Guarded asks
 * before an edit; Notes freely and Full trust do not), and anything outside
 * the folder is asked by Claude Code whatever the rows say.
 */
export interface PermRows {
  /** Small read-only helpers: listing, counting words, the date, Spotlight. */
  helpers: 'free' | 'ask'
  web: 'free' | 'ask'
  programs: 'free' | 'ask'
  delete: Perm
}
/** What each safety starts the rows on. */
export function permsFor(safety: SafetyId): PermRows {
  if (safety === 'autonomous') return { helpers: 'free', web: 'free', programs: 'free', delete: 'free' }
  return { helpers: safety === 'standard' ? 'free' : 'ask', web: 'ask', programs: 'ask', delete: 'ask' }
}
/** The small helpers, as Claude Code rules: commands that only look. */
export const HELPERS: readonly string[] = [
  'Bash(ls *)',
  'Bash(wc *)',
  'Bash(date)',
  'Bash(date *)',
  'Bash(mdfind *)',
  'Bash(mdls *)',
  'Bash(file *)',
  'Bash(stat *)',
  'Bash(du *)'
]

/** A guided new vault, or a vault the person has already. */
export type SetupMode = 'new' | 'existing'

export interface SetupAnswers {
  mode: SetupMode
  language: LanguageId
  safety: SafetyId
  /** The rows the safety alone does not settle; written as rules (`permissionRules`). */
  perms: PermRows
  /** House rules, ticked, and the person's own, one sentence each. */
  rules: RuleId[]
  ownRules: string[]
  /** For a vault the person has: whether Lanes adds its section to CLAUDE.md. A new vault always gets it. */
  claudeSection: boolean
  /** The folder, absolute. */
  folder: string
  /** Starter folders: offered for a folder with no notes, empty when not taken. */
  layout: LayoutFolder[]
  /** What the person is working on now, up to three: a folder under projects and a lane each. */
  projects: string[]
  /** Top-level folders of a folder that has notes, each made a lane under its own name. */
  lanesFrom: string[]
  about: About
  skills: SkillId[]
  theme: ThemeId
  highlight: HighlightId
  textScale: number
  /** Lanes UI into `ui/`, and the section that tells Claude to use it. */
  lanesUi: boolean
}

/** One thing a plan does. Folders end in `/`. */
export interface PlanItem {
  path: string
  kind: 'folder' | 'note' | 'skill' | 'claude' | 'ui' | 'settings'
  /** What is written: the file's text, CLAUDE.md's whole new text, or null for a folder or `ui/`. */
  text: string | null
  /** make: new · keep: there already, left as it is · section: CLAUDE.md's section put in or replaced · rules: added to a settings file that is there. */
  act: 'make' | 'keep' | 'section' | 'rules'
}

export interface SetupPlan {
  items: PlanItem[]
  /** The settings, written to the state file with the folder. */
  state: Partial<AppState>
  /** Lanes added by this run — beside the person's own, never over them. */
  newLanes: LaneDef[]
  /** The note the window opens on afterwards, if any. */
  open: string | null
}

export const SECTION_OPEN = '<!-- lanes:setup — written by Lanes setup. Running it again replaces only what is between these two lines. -->'
export const SECTION_CLOSE = '<!-- /lanes:setup -->'

/**
 * CLAUDE.md with the setup's section in it: put between the markers when they
 * are there, and after everything else when they are not. Nothing outside the
 * markers is touched, and a file with an opening marker but no closing one is
 * appended to rather than cut at a guess.
 */
export function mergeSection(existing: string | null, section: string): string {
  const block = `${SECTION_OPEN}\n${section.trim()}\n${SECTION_CLOSE}\n`
  if (existing === null || existing.trim() === '') return block
  const at = existing.indexOf(SECTION_OPEN)
  const end = at === -1 ? -1 : existing.indexOf(SECTION_CLOSE, at)
  if (at !== -1 && end !== -1) {
    const after = existing.slice(end + SECTION_CLOSE.length).replace(/^\n/, '')
    return existing.slice(0, at) + block + after
  }
  return `${existing.replace(/\s*$/, '')}\n\n${block}`
}

/** A name safe as one folder of the vault: no separators, no leading dot, trimmed; empty when nothing is left. */
export function folderName(name: string): string {
  return name
    .replace(/[/\\:\0]/g, '-')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 80)
}

export interface PlanContext {
  lang: Lang
  /** Whether a vault-relative path is there already. */
  exists: (rel: string) => boolean
  /** CLAUDE.md as it is now, or null. */
  claudeMd: string | null
  /** The person's lanes as they are. */
  lanes: LaneDef[]
  /** The vault's `.claude/settings.json` as it is now, or null. */
  settingsJson?: string | null
  /** A new lane's id from its name — the lanes editor's rule (slug + four random characters); fixed in the checks. */
  laneId: (name: string) => string
}

/** The folder a role ended up in, when the layout made it; null otherwise. */
function roleFolder(layout: LayoutFolder[], role: FolderRole): string | null {
  const f = layout.find((l) => l.role === role && l.on)
  const name = f ? folderName(f.name) : ''
  return name || null
}

export function planSetup(a: SetupAnswers, ctx: PlanContext): SetupPlan {
  const items: PlanItem[] = []
  const add = (path: string, kind: PlanItem['kind'], text: string | null): void => {
    if (items.some((i) => i.path === path)) return
    items.push({ path, kind, text, act: ctx.exists(path.replace(/\/$/, '')) ? 'keep' : 'make' })
  }

  const fresh = a.mode !== 'existing'
  // The starter folders, and a project folder for each thing being worked on.
  // A vault the person has keeps its own layout: nothing is made in it but
  // what they ticked on the quick check.
  const layout = fresh ? a.layout.filter((l) => l.on && folderName(l.name)) : []
  // Never delete, move to Archive: the rule needs the folder.
  if (fresh && a.rules.includes('archive') && !layout.some((l) => l.role === 'archive')) {
    layout.push({ role: 'archive', name: DEFAULT_NAMES[ctx.lang].archive, on: true })
  }
  for (const l of layout) add(`${folderName(l.name)}/`, 'folder', null)
  const projectsDir = roleFolder(layout, 'projects')
  const projects = [...new Set(a.projects.map(folderName).filter(Boolean))].slice(0, 3)
  for (const p of projects) add(projectsDir ? `${projectsDir}/${p}/` : `${p}/`, 'folder', null)

  // Lanes: one per project, and one per top-level folder picked — never a
  // second lane on a folder or a name a lane already has.
  const newLanes: LaneDef[] = []
  const taken = (name: string, folder: string): boolean =>
    [...ctx.lanes, ...newLanes].some(
      (l) => l.folder.toLowerCase() === folder.toLowerCase() || slug(l.name) === slug(name)
    )
  const lane = (name: string, folder: string): void => {
    if (!name || !folder || taken(name, folder)) return
    newLanes.push({ id: ctx.laneId(name), name, folder })
  }
  for (const p of projects) lane(p, projectsDir ? `${projectsDir}/${p}` : p)
  for (const f of a.lanesFrom) lane(f, f)

  const where = {
    inbox: roleFolder(layout, 'inbox'),
    projects: projectsDir,
    daily: roleFolder(layout, 'daily'),
    people: roleFolder(layout, 'people'),
    templates: roleFolder(layout, 'templates'),
    sources: roleFolder(layout, 'sources'),
    meetings: roleFolder(layout, 'meetings'),
    archive: roleFolder(layout, 'archive'),
    notes: roleFolder(layout, 'notes'),
    topics: roleFolder(layout, 'topics'),
    writing: roleFolder(layout, 'writing')
  }

  // The person's own notes, in the language they picked.
  const startHere = ctx.lang === 'de' ? 'Hier anfangen.md' : 'Start here.md'
  // Only for a folder setup laid out: one with notes of its own has its own way in.
  const laidOut = layout.length > 0
  if (laidOut) add(startHere, 'note', startHereNote(ctx.lang, { where, projects, skills: a.skills, lanesUi: a.lanesUi }))
  // A vault the person has gets an about-me only when they said something for it.
  const said = Boolean(a.about.name || a.about.work || a.about.uses.length || a.about.always)
  if (fresh || said) add('about-me.md', 'note', aboutMeNote(ctx.lang, a.about))
  if (where.templates) add(`${where.templates}/daily.md`, 'note', ctx.lang === 'de' ? DAILY_DE : DAILY_EN)
  // Keep a log: the rule needs the note to keep it in.
  if (fresh && a.rules.includes('log')) add('log.md', 'note', ctx.lang === 'de' ? LOG_DE : LOG_EN)

  // What Claude reads, in English like everything Lanes sends.
  for (const id of SKILLS.map((s) => s.id).filter((id) => a.skills.includes(id))) {
    add(`.claude/skills/${id}/SKILL.md`, 'skill', skillText(id, { where, lanesUi: a.lanesUi }))
  }
  if (a.lanesUi) add('ui/', 'ui', null)
  if (fresh || a.claudeSection) {
    const section = claudeSection({
      where,
      lanesUi: a.lanesUi,
      about: fresh || said || ctx.exists('about-me.md'),
      rules: houseRules(ctx.lang, a.rules, a.ownRules, where)
    })
    items.push({ path: 'CLAUDE.md', kind: 'claude', text: mergeSection(ctx.claudeMd, section), act: ctx.claudeMd === null ? 'make' : 'section' })
  }

  // What Claude may do, as rules in Claude Code's own permission file.
  const rules = permissionRules(a.perms, a.safety)
  if (hasRules(rules)) {
    const now = ctx.settingsJson ?? null
    const text = mergeRules(now, rules)
    items.push({ path: '.claude/settings.json', kind: 'settings', text, act: now === null ? 'make' : text === null ? 'keep' : 'rules' })
  }

  const state: Partial<AppState> = {
    language: a.language,
    safety: a.safety,
    theme: a.theme,
    highlight: a.highlight,
    textScale: a.textScale
  }
  if (where.inbox) state.newNoteFolder = where.inbox
  return { items, state, newLanes, open: laidOut ? startHere : fresh || said ? 'about-me.md' : null }
}

/** Claude Code's rule for a delete, in both the forms Claude writes it. */
const DELETES = ['Bash(rm *)', 'Bash(rmdir *)']

/**
 * The permission rows as rules for `.claude/settings.json`. Only what the
 * safety does not already settle: the small helpers, web and programs let
 * through when they are free, deleting stopped when it is never — and kept asking when programs are
 * free but deleting is not, since an allow for every command would cover it.
 */
export function permissionRules(p: PermRows, safety: SafetyId): RuleSet {
  const allow: string[] = []
  const ask: string[] = []
  const deny: string[] = []
  const all = safety === 'autonomous'
  if (p.helpers === 'free' && p.programs !== 'free' && !all) allow.push(...HELPERS)
  if (p.web === 'free' && !all) allow.push('WebSearch', 'WebFetch(domain:*)')
  if (p.programs === 'free' && !all) allow.push('Bash')
  if (p.delete === 'never') deny.push(...DELETES)
  else if (p.delete === 'ask' && (p.programs === 'free' || all)) ask.push(...DELETES)
  return { allow, ask, deny }
}

/** The house rules as sentences, in the language picked; the person's own as they wrote them. */
export function houseRules(lang: Lang, ids: readonly RuleId[], own: readonly string[], where: Where): string[] {
  const de = lang === 'de'
  const inbox = where.inbox ? `\`${where.inbox}/\`` : de ? 'den Eingang' : 'the inbox'
  const archive = where.archive ? `\`${where.archive}/\`` : de ? 'ein Archiv' : 'an archive folder'
  const said: Record<RuleId, string> = de
    ? {
        keep: 'Meine Worte bleiben. Schlag Änderungen an meinem Text vor, statt ihn umzuschreiben.',
        link: 'Verknüpfe neue Notizen mit verwandten, mit [[Links]].',
        cite: 'Sag, aus welchen Notizen eine Antwort stammt.',
        inbox: `Neue Notizen kommen nach ${inbox}, wenn ich nichts anderes sage.`,
        archive: `Lösch nie etwas. Verschieb es stattdessen nach ${archive}.`,
        log: 'Führ ein kurzes Protokoll der Änderungen in `log.md`.'
      }
    : {
        keep: 'Keep my words. Suggest changes to what I wrote instead of rewriting it.',
        link: 'Link new notes to related ones with [[links]].',
        cite: 'Say which notes an answer comes from.',
        inbox: `New notes go to ${inbox} unless I say otherwise.`,
        archive: `Never delete. Move things to ${archive} instead.`,
        log: 'Keep a short log of what changed, in `log.md`.'
      }
  const out = RULES.filter((id) => ids.includes(id)).map((id) => said[id])
  for (const o of own) {
    const one = o.replace(/\s*\n\s*/g, ' ').trim().slice(0, 300)
    if (one && !out.includes(one)) out.push(one)
  }
  return out.slice(0, 20)
}

/** The daily note's template: its heading is the day's, put in when a note is made from it. */
/** `log.md`, for the house rule that keeps one: a heading and the way entries go. */
const LOG_EN = `# Log

What changed in this vault, newest first. Claude adds a line after each change: the date, what changed, and links to the notes.
`
const LOG_DE = `# Protokoll

Was sich in diesem Vault geändert hat, das Neueste oben. Claude ergänzt nach jeder Änderung eine Zeile: das Datum, was sich geändert hat, und Links zu den Notizen.
`

const DAILY_EN = '# Daily note\n\n## Plan\n\n- [ ] \n\n## Notes\n\n## Done\n'
const DAILY_DE = '# Tagesnotiz\n\n## Plan\n\n- [ ] \n\n## Notizen\n\n## Erledigt\n'
