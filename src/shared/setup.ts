import type { AppState, HighlightId, LaneDef, SafetyId, ThemeId } from './types'
import type { Lang, LanguageId } from './i18n.ts'
import { slug } from './lanes.ts'
import { SKILLS, skillText, type SkillId } from './setupSkills.ts'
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
export type FolderRole = 'inbox' | 'projects' | 'daily' | 'people' | 'templates'
export const ROLES: readonly FolderRole[] = ['inbox', 'projects', 'daily', 'people', 'templates']

export interface LayoutFolder {
  role: FolderRole
  name: string
  on: boolean
}

/** The starter names in each language. `_templates` is the convention Lanes reads (threadIndex.ts), so it is the same in both. */
export const DEFAULT_NAMES: Record<Lang, Record<FolderRole, string>> = {
  en: { inbox: 'inbox', projects: 'projects', daily: 'daily', people: 'people', templates: '_templates' },
  de: { inbox: 'Eingang', projects: 'Projekte', daily: 'Tagesnotizen', people: 'Personen', templates: '_templates' }
}

export function defaultLayout(lang: Lang): LayoutFolder[] {
  return ROLES.map((role) => ({ role, name: DEFAULT_NAMES[lang][role], on: true }))
}

/** What someone will use Lanes for, as the About-you chips offer it. */
export const USES = ['writing', 'research', 'projects', 'journal', 'studies', 'pages', 'tech'] as const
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

export interface SetupAnswers {
  language: LanguageId
  safety: SafetyId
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
  kind: 'folder' | 'note' | 'skill' | 'claude' | 'ui'
  /** What is written: the file's text, CLAUDE.md's whole new text, or null for a folder or `ui/`. */
  text: string | null
  /** make: new · keep: there already, left as it is · section: CLAUDE.md's section put in or replaced. */
  act: 'make' | 'keep' | 'section'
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

  // The starter folders, and a project folder for each thing being worked on.
  const layout = a.layout.filter((l) => l.on && folderName(l.name))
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
    templates: roleFolder(layout, 'templates')
  }

  // The person's own notes, in the language they picked.
  const startHere = ctx.lang === 'de' ? 'Hier anfangen.md' : 'Start here.md'
  // Only for a folder setup laid out: one with notes of its own has its own way in.
  const fresh = layout.length > 0
  if (fresh) add(startHere, 'note', startHereNote(ctx.lang, { where, projects, skills: a.skills, lanesUi: a.lanesUi }))
  add('about-me.md', 'note', aboutMeNote(ctx.lang, a.about))
  if (where.templates) add(`${where.templates}/daily.md`, 'note', ctx.lang === 'de' ? DAILY_DE : DAILY_EN)

  // What Claude reads, in English like everything Lanes sends.
  for (const id of SKILLS.map((s) => s.id).filter((id) => a.skills.includes(id))) {
    add(`.claude/skills/${id}/SKILL.md`, 'skill', skillText(id, { where, lanesUi: a.lanesUi }))
  }
  if (a.lanesUi) add('ui/', 'ui', null)
  const section = claudeSection({ where, lanesUi: a.lanesUi })
  items.push({ path: 'CLAUDE.md', kind: 'claude', text: mergeSection(ctx.claudeMd, section), act: ctx.claudeMd === null ? 'make' : 'section' })

  const state: Partial<AppState> = {
    language: a.language,
    safety: a.safety,
    theme: a.theme,
    highlight: a.highlight,
    textScale: a.textScale
  }
  if (where.inbox) state.newNoteFolder = where.inbox
  return { items, state, newLanes, open: fresh ? startHere : 'about-me.md' }
}

/** The daily note's template: its heading is the day's, put in when a note is made from it. */
const DAILY_EN = '# Daily note\n\n## Plan\n\n- [ ] \n\n## Notes\n\n## Done\n'
const DAILY_DE = '# Tagesnotiz\n\n## Plan\n\n- [ ] \n\n## Notizen\n\n## Erledigt\n'
