import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { k, langOf, setLang, t, tn, type Lang, type LanguageId } from '@shared/i18n'
import type { HighlightId, SafetyId, ThemeId } from '@shared/types'
import {
  DEFAULT_NAMES,
  DEFAULT_RULES,
  LAYOUTS,
  NO_ABOUT,
  RULES,
  folderName,
  permsFor,
  type About,
  type AuthLook,
  type FolderLook,
  type FolderRole,
  type FoundVault,
  type LayoutFolder,
  type LayoutId,
  type PermRows,
  type PlanItem,
  type RuleId,
  type SetupAnswers,
  type SetupInfo,
  type SetupMode,
  type SetupPlan,
  type UseId
} from '@shared/setup'
import { SKILLS, startingSkills, type SkillId } from '@shared/setupSkills'
import { SIGN_IN_COMMAND } from '@shared/signin'
import { applyHighlight, applyTheme, onSystemThemeChange, resolveTheme } from '../lib/theme'
import '../styles/setup.css'

/**
 * THE SETUP WINDOW'S PAGE — the first thing a new install shows (main's
 * setup.ts opens it, before there is a folder or a main window).
 *
 * Two ways in from the welcome: the guided setup of a new vault (how it
 * works, Claude, the folder, about you, house rules, permissions, ready),
 * or the quick check of a vault the person has (pick it, check it, ready).
 * Every answer is held here until the last screen: Ready asks main what the
 * answers would write, shows the list, and only *Set up* writes it.
 *
 * On the left the questions, on the right a stage that shows what each one
 * means: the idea as layers, the chain from the Mac to Claude, the folder
 * and the line Claude stays inside, about-me.md and CLAUDE.md writing
 * themselves as they are answered, the rings of what Claude may do, and the
 * vault that is about to exist. Drawn as the onboarding boards on the design
 * canvas (styles/setup.css).
 */

type StepId = 'welcome' | 'idea' | 'claude' | 'folder' | 'about' | 'rules' | 'perms' | 'ready' | 'fpick' | 'fcheck'

const ORDER: Record<SetupMode, StepId[]> = {
  new: ['idea', 'claude', 'folder', 'about', 'rules', 'perms', 'ready'],
  existing: ['fpick', 'fcheck', 'ready']
}

const STEP_LABEL: Record<Exclude<StepId, 'welcome'>, string> = {
  idea: k('How it works'),
  claude: k('Claude'),
  folder: k('Folder'),
  about: k('About you'),
  rules: k('House rules'),
  perms: k('Permissions'),
  ready: k('Ready'),
  fpick: k('Your vault'),
  fcheck: k('Quick check')
}

const IC = {
  folder: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  newv: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z M12 11v5 M9.5 13.5h5',
  oldv: 'M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2h8.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z M9.5 13.5h5 M12.5 11.5l2 2l-2 2',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  arrow: 'M5 12h14 M13 6l6 6l-6 6',
  back: 'M19 12H5 M11 6l-6 6l6 6',
  mac: 'M5 6h14v9H5z M3 18h18',
  cloud: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5A4.25 4.25 0 0 0 7 18z',
  sync: 'M4 12a8 8 0 0 1 14-5.3 M20 12a8 8 0 0 1-14 5.3 M18 3v4h-4 M6 21v-4h4',
  dots: 'M5 12h.01 M12 12h.01 M19 12h.01',
  note: 'M6 3h8.5L19 7.5V21H6z M14 3v5h5',
  src: 'M6 3h8.5L19 7.5V21H6z M14 3v5h5 M9 13h6 M9 16.5h4',
  thread: 'M4 5h16v11H9l-5 4z',
  lock: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  shield: 'M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6z',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z M10 20.5a2 2 0 0 0 4 0',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L4 17.6V20h3v-2h2v-2h2l1.1-1.1A5.5 5.5 0 0 1 14.5 4z M16 8h.01',
  term: 'M4 5h16v14H4z M7.5 9.5l3 2.5l-3 2.5 M12.5 15h4',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8z M4.5 20a7.5 7.5 0 0 1 15 0',
  chat: 'M5 5h14v10h-8l-4 4v-4H5z M9 9.5h6 M9 12h4',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M3 12h18 M12 3c3 3.2 3 14.8 0 18 M12 3c-3 3.2-3 14.8 0 18',
  trash: 'M5 7h14 M9 7V4.5h6V7 M7 7l1 13h8l1-13',
  pencil: 'M4 20h4L19 9l-4-4L4 16z',
  eye: 'M2.5 12s3.5-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14z M16 16l4.5 4.5',
  noentry: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M5.6 5.6l12.8 12.8',
  chev: 'M6 9l6 6l6-6',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8z M12 2.5v2 M12 19.5v2 M2.5 12h2 M19.5 12h2 M5.3 5.3l1.4 1.4 M17.3 17.3l1.4 1.4 M5.3 18.7l1.4-1.4 M17.3 6.7l1.4-1.4',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  sparkle: 'M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z M18.5 15.5l.7 1.8l1.8.7l-1.8.7l-.7 1.8l-.7-1.8l-1.8-.7l1.8-.7z',
  broom: 'M15 4l-6 9 M6.5 12.5l5 3L10 21H4.5z',
  inbox: 'M4 13l2.5-8h11L20 13v6H4z M4 13h4.5l1 2.5h5l1-2.5H20',
  lanes: 'M7 6v12 M12 9v9 M17 4v14',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M12 11v5.5 M12 7.8v.2',
  interview: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M6 11a6 6 0 0 0 12 0 M12 17v4',
  page: 'M4 5h16v14H4z M4 9h16 M9 9v10'
}

function I({ d, w = 1.6, cls }: { d: string; w?: number; cls?: string }): React.JSX.Element {
  return (
    <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/* ---------- the words, in tables translated where they are shown ---------- */

type QId = 'name' | 'work' | 'uses' | 'projects' | 'tone' | 'always'
const QS: QId[] = ['name', 'work', 'uses', 'projects', 'tone', 'always']
const Q_TEXT: Record<QId, string> = {
  name: k('What should I call you?'),
  work: k('What do you do, in a sentence?'),
  uses: k('What will you use Lanes for?'),
  projects: k('What are you working on right now?'),
  tone: k('How should I answer you?'),
  always: k('Anything I should always keep in mind?')
}

const USE_CHIPS: UseId[] = ['projects', 'research', 'writing', 'meetings', 'journal', 'studies', 'ideas']
const USE_LABEL: Partial<Record<UseId, string>> = {
  projects: k('Projects and tasks'),
  research: k('Research'),
  writing: k('Writing'),
  meetings: k('Meetings'),
  journal: k('A journal'),
  studies: k('Studies'),
  ideas: k('Ideas')
}

type Tone = 'short' | 'fit' | 'long'
const TONE_CHIP: Record<Tone, string> = { short: k('Short and direct'), fit: k('As it fits'), long: k('Thorough') }
const TONE_LINE: Record<Tone, string> = { short: k('Short and direct'), fit: k('As long as it needs'), long: k('Thorough, with reasons') }
const REPLY_CHIP: Record<About['replyIn'], string> = { mine: k('In my language'), en: k('English'), de: k('German') }
const REPLY_LINE: Record<About['replyIn'], string> = {
  mine: k('in the language I write in'),
  en: k('in English'),
  de: k('in German')
}

const RULE_TEXT: Record<RuleId, string> = {
  keep: k('Keep my words. Suggest changes to what I wrote instead of rewriting it.'),
  link: k('Link new notes to related ones with [[links]].'),
  cite: k('Say which notes an answer comes from.'),
  inbox: k('New notes go to the Inbox unless I say otherwise.'),
  archive: k('Never delete. Move things to Archive instead.'),
  log: k('Keep a short log of what changed, in log.md.')
}

const LAYOUT_LABEL: Record<LayoutId, string> = { simple: k('Simple'), projects: k('Projects'), research: k('Research') }

const ROLE_NOTE: Record<FolderRole, string> = {
  inbox: k('New notes land here'),
  notes: k('Everything else'),
  sources: k('PDFs, clippings, meetings'),
  archive: k('Instead of deleting'),
  projects: k('A folder per project'),
  people: k('A note per person'),
  meetings: k('A note per meeting'),
  daily: k('A note per day'),
  topics: k('A note per topic'),
  writing: k('Drafts'),
  templates: k('Templates for new notes')
}

const LEVELS: { id: SafetyId; ic: string; title: string; d: string }[] = [
  { id: 'guarded', ic: IC.lock, title: k('Ask me first'), d: k('Asks before every change, command or web visit.') },
  { id: 'standard', ic: IC.note, title: k('Notes freely'), d: k('Edits notes freely. Asks before programs, the web and deleting.') },
  { id: 'autonomous', ic: IC.shield, title: k('Full trust'), d: k('Does anything in this folder without asking. For Claude Code regulars.') }
]

type RowId = 'read' | 'edit' | keyof PermRows | 'outside'
type Val = 'free' | 'ask' | 'never'
const ROWS: { id: RowId; ic: string; label: string; opts: Val[] }[] = [
  { id: 'read', ic: IC.eye, label: k('Read and search your notes'), opts: ['free'] },
  { id: 'edit', ic: IC.pencil, label: k('Create and edit notes'), opts: ['free', 'ask'] },
  { id: 'helpers', ic: IC.search, label: k('Small helpers: list files, count words, dates'), opts: ['free', 'ask'] },
  { id: 'web', ic: IC.globe, label: k('Look things up on the web'), opts: ['free', 'ask'] },
  { id: 'programs', ic: IC.term, label: k('Run programs and scripts'), opts: ['free', 'ask'] },
  { id: 'delete', ic: IC.trash, label: k('Delete files'), opts: ['free', 'ask', 'never'] },
  { id: 'outside', ic: IC.noentry, label: k('Anything outside this folder'), opts: ['ask'] }
]
const VAL_LABEL: Record<Val, string> = { free: k('Free'), ask: k('Ask'), never: k('Never') }

type Place = 'mac' | 'icloud' | 'dropbox' | 'else'
const PLACES: { id: Place; ic: string; title: string; d: string; base: string }[] = [
  { id: 'mac', ic: IC.mac, title: k('On this Mac'), d: k('Fastest. Stays on this Mac.'), base: k('Documents') },
  { id: 'icloud', ic: IC.cloud, title: k('iCloud Drive'), d: k('Synced to your other Macs.'), base: k('iCloud Drive') },
  { id: 'dropbox', ic: IC.sync, title: k('Dropbox'), d: k('Synced wherever you use Dropbox.'), base: k('Dropbox') },
  { id: 'else', ic: IC.dots, title: k('Somewhere else'), d: k('Choose any folder.'), base: '' }
]

/** The routines offered on the house-rules screen: every starter skill but the interview, which About you asks. */
const ROUTINES = SKILLS.filter((s) => s.id !== 'get-to-know-me')

const EMPTY_PROJECTS = ['', '', '']

/* ---------- the window ---------- */

export default function Setup(): React.JSX.Element {
  const [info, setInfo] = useState<SetupInfo | null>(null)
  const [language, setLanguage] = useState<LanguageId>('system')
  const [mode, setMode] = useState<SetupMode | null>(null)
  const [step, setStep] = useState<StepId>('welcome')
  const [, redraw] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)

  // How it works
  const [idea, setIdea] = useState(0)

  // Claude
  const [auth, setAuth] = useState<AuthLook | 'asking'>('asking')
  const [installing, setInstalling] = useState(false)
  const [installFailed, setInstallFailed] = useState(false)
  const [signing, setSigning] = useState(false)
  const [showCmd, setShowCmd] = useState(false)

  // Folder (new) and vault (existing)
  const [place, setPlace] = useState<Place>('mac')
  const [vname, setVname] = useState('')
  const [planned, setPlanned] = useState<{ path: string; shown: string } | null>(null)
  const [placeFailed, setPlaceFailed] = useState(false)
  const [folder, setFolder] = useState<FolderLook | null>(null)
  const [vaults, setVaults] = useState<FoundVault[] | null>(null)
  const [looking, setLooking] = useState(false)
  const [chosen, setChosen] = useState<number | 'other' | null>(null)

  // About you
  const [q, setQ] = useState(0)
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState('')
  const [about, setAbout] = useState<About>(NO_ABOUT)
  const [tone, setTone] = useState<Tone>('fit')
  const [projects, setProjects] = useState<string[]>(EMPTY_PROJECTS)
  const [skipped, setSkipped] = useState<Partial<Record<QId, boolean>>>({})
  const [interview, setInterview] = useState<boolean | null>(null)
  const [flash, setFlash] = useState<{ f: string; n: number }>({ f: '', n: 0 })

  // House rules
  const [layoutId, setLayoutId] = useState<LayoutId>('projects')
  const [rules, setRules] = useState<RuleId[]>([...DEFAULT_RULES])
  const [own, setOwn] = useState<string[]>([])
  const [ownDraft, setOwnDraft] = useState('')
  const [routines, setRoutines] = useState<SkillId[] | null>(null)
  const [lanesUi, setLanesUi] = useState(true)

  // Permissions
  const [level, setLevel] = useState<SafetyId>('standard')
  const [over, setOver] = useState<Partial<PermRows>>({})
  const [macF, setMacF] = useState<'no' | 'yes' | 'denied'>('no')
  const [macN, setMacN] = useState<'no' | 'asked' | 'skip'>('no')

  // Quick check (existing)
  const [fo, setFo] = useState({ perm: true, section: false, interview: true })

  // Ready
  const [theme, setTheme] = useState<ThemeId>('auto')
  const [highlight, setHighlight] = useState<HighlightId>('yellow')
  const [textScale, setTextScale] = useState(1)
  const [plan, setPlan] = useState<SetupPlan | null>(null)
  const [writing, setWriting] = useState(-1)
  const [done, setDone] = useState(false)

  const lang: Lang = langOf(language, info?.systemLang ?? 'en')
  setLang(lang)
  const again = info?.again === true
  const order = useMemo(
    () => (mode ? ORDER[mode].filter((s) => !(again && (s === 'folder' || s === 'fpick'))) : []),
    [mode, again]
  )
  const at = order.indexOf(step)

  const askAuth = useCallback(async () => {
    setAuth('asking')
    setAuth(await window.lanes.setup.auth())
  }, [])

  useEffect(() => {
    void (async () => {
      const i = await window.lanes.setup.info()
      if (!i) return
      setInfo(i)
      setLanguage(i.language)
      setTheme(i.start.theme)
      setHighlight(i.start.highlight)
      setTextScale(i.start.textScale)
      if (i.again) setLevel(i.start.safety)
      if (i.folder) {
        setFolder(i.folder)
        setLanesUi(!i.folder.ui)
      }
      void askAuth()
    })()
  }, [askAuth])

  // The window wears the theme as it is picked: the window is the preview.
  useEffect(() => {
    applyTheme(theme, textScale)
    applyHighlight(highlight)
    if (theme !== 'auto') return
    return onSystemThemeChange(() => applyTheme('auto', textScale))
  }, [theme, highlight, textScale])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title = t('Set up Lanes')
  }, [lang])

  // Each screen starts at its top; the interview keeps its newest question in view.
  useEffect(() => {
    scroller.current?.scrollTo(0, 0)
  }, [step])
  useEffect(() => {
    if (step !== 'about') return
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [q, typing, interview, step])

  const pickLanguage = (id: LanguageId): void => {
    setLanguage(id)
    void window.lanes.setup.language(id)
    redraw((n) => n + 1)
  }

  /* ---------- what the answers come to ---------- */

  const names = DEFAULT_NAMES[lang]
  const vaultName = folderName(vname) || t('Notes')
  // The layout only for a folder with nothing in it: a new one, or an empty one picked.
  const freshFolder = mode === 'new' && (planned !== null || (folder !== null && folder.notes === 0))
  const layoutRoles: FolderRole[] = useMemo(() => {
    const roles = [...LAYOUTS[layoutId]]
    if (rules.includes('archive') && !roles.includes('archive')) roles.splice(roles.indexOf('templates'), 0, 'archive')
    return roles
  }, [layoutId, rules])
  const layout: LayoutFolder[] = layoutRoles.map((role) => ({ role, name: names[role], on: true }))
  const routinesOn = routines ?? startingSkills(about.uses).filter((id) => id !== 'get-to-know-me')
  const base = permsFor(level)
  const perm = (id: RowId): Val =>
    id === 'read' ? 'free' : id === 'outside' ? 'ask' : id === 'edit' ? (level === 'guarded' ? 'ask' : 'free') : (over[id] ?? base[id])
  const rows: PermRows = { helpers: perm('helpers') as PermRows['helpers'], web: perm('web') as PermRows['web'], programs: perm('programs') as PermRows['programs'], delete: perm('delete') }
  const custom = (Object.keys(over) as (keyof PermRows)[]).some((id) => over[id] !== base[id])

  const answers = useCallback((): SetupAnswers => {
    const isNew = mode !== 'existing'
    const said: About = {
      ...about,
      name: skipped.name ? '' : about.name,
      work: skipped.work ? '' : about.work,
      uses: skipped.uses ? [] : about.uses,
      length: skipped.tone ? '' : tone === 'short' ? 'short' : tone === 'long' ? 'thorough' : '',
      replyIn: skipped.tone ? 'mine' : about.replyIn,
      always: skipped.always ? '' : about.always
    }
    const have = folder?.skills ?? []
    const skills: SkillId[] = isNew
      ? [...(interview ? (['get-to-know-me'] as SkillId[]) : []), ...routinesOn]
      : fo.interview
        ? ['get-to-know-me']
        : []
    return {
      mode: isNew ? 'new' : 'existing',
      language,
      safety: level,
      // No permission file on the quick check unless it is ticked: rows that settle nothing.
      perms: isNew || fo.perm ? rows : { helpers: 'ask', web: 'ask', programs: 'ask', delete: 'free' },
      rules: isNew ? rules : [],
      ownRules: isNew ? own : [],
      claudeSection: isNew || fo.section,
      folder: planned?.path ?? folder?.path ?? '',
      layout: isNew && freshFolder ? layout : [],
      projects: isNew && freshFolder && !skipped.projects ? projects.filter((p) => folderName(p)) : [],
      lanesFrom: [],
      about: isNew ? said : NO_ABOUT,
      skills: skills.filter((id) => !have.includes(id)),
      theme,
      highlight,
      textScale,
      lanesUi: isNew && lanesUi && !folder?.ui
    }
  }, [mode, about, skipped, tone, folder, interview, routinesOn, fo, language, level, rows, rules, own, planned, freshFolder, layout, projects, theme, highlight, textScale, lanesUi])

  // Ready asks main what the answers come to, each time it is reached.
  useEffect(() => {
    if (step !== 'ready' && step !== 'fcheck') return
    if (!planned && !folder) return
    setPlan(null)
    void window.lanes.setup.plan(answers()).then(setPlan)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, fo, level])

  /* ---------- moving ---------- */

  const go = (to: StepId): void => {
    setStep(to)
    setWriting(-1)
    setDone(false)
  }
  const start = (m: SetupMode): void => {
    setMode(m)
    const first = ORDER[m].filter((s) => !(again && (s === 'folder' || s === 'fpick')))[0]
    go(first)
  }
  const next = (): void => {
    if (at >= 0 && at < order.length - 1) go(order[at + 1])
  }
  const back = (): void => {
    if (at > 0) go(order[at - 1])
    else {
      setMode(null)
      go('welcome')
    }
  }

  const claudeReady = typeof auth === 'object' && auth !== null && auth.loggedIn
  const canGo = step === 'folder' ? planned !== null || folder !== null : step === 'fpick' ? folder !== null : step === 'claude' ? claudeReady : true

  /* ---------- Claude ---------- */

  const install = async (): Promise<void> => {
    setInstalling(true)
    setInstallFailed(false)
    const r = await window.lanes.setup.install()
    setInstalling(false)
    if (!r.ok) setInstallFailed(true)
    await askAuth()
  }
  const signin = async (): Promise<void> => {
    setSigning(true)
    await window.lanes.setup.signin()
    setSigning(false)
    await askAuth()
  }

  /* ---------- the folder ---------- */

  // Main works out the path from a place and a name, and holds it; nothing is made until Set up.
  useEffect(() => {
    if (step !== 'folder' || place === 'else') return
    const name = folderName(vname) || t('Notes')
    let live = true
    const timer = setTimeout(() => {
      void window.lanes.setup.place(place, name).then((p) => {
        if (!live) return
        setPlanned(p)
        setPlaceFailed(!p)
        if (p) setFolder(null)
      })
    }, 180)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [step, place, vname, lang])
  const chooseElse = async (choose: boolean): Promise<void> => {
    setPlace('else')
    const p = await window.lanes.setup.place('else', folderName(vname) || t('Notes'), choose)
    setPlanned(p)
    setPlaceFailed(!p)
    if (p) setFolder(null)
  }
  useEffect(() => {
    if (step === 'folder' && place === 'else' && planned) void chooseElse(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vname])

  const lookForVaults = async (): Promise<void> => {
    setLooking(true)
    setVaults(await window.lanes.setup.vaults())
    setLooking(false)
  }
  const chooseVault = async (i: number): Promise<void> => {
    setChosen(i)
    const look = await window.lanes.setup.choose(i)
    if (look) {
      setFolder(look)
      setPlanned(null)
      setLanesUi(!look.ui)
    }
  }
  const pickOther = async (): Promise<void> => {
    const look = await window.lanes.setup.pick()
    if (!look) return
    setChosen('other')
    setFolder(look)
    setPlanned(null)
    setLanesUi(!look.ui)
  }

  /* ---------- about you ---------- */

  const bump = (f: string): void => setFlash((x) => ({ f, n: x.n + 1 }))
  const commit = (skip: boolean): void => {
    if (q >= QS.length) return
    const f = QS[q]
    if (f === 'name' || f === 'work' || f === 'always') {
      const v = skip ? '' : draft.trim()
      setAbout((a) => ({ ...a, [f]: v }))
      setSkipped((s) => ({ ...s, [f]: !v }))
    } else setSkipped((s) => ({ ...s, [f]: skip }))
    setQ(q + 1)
    setDraft('')
    setTyping(true)
    bump(f)
    setTimeout(() => setTyping(false), 520)
  }
  const restart = (): void => {
    setQ(0)
    setDraft('')
    setInterview(null)
    setAbout(NO_ABOUT)
    setTone('fit')
    setProjects(EMPTY_PROJECTS)
    setSkipped({})
  }
  const answerOf = (f: QId): string | null => {
    if (skipped[f]) return null
    if (f === 'name' || f === 'work' || f === 'always') return about[f] || null
    if (f === 'uses') return about.uses.length ? about.uses.map((u) => t(USE_LABEL[u] ?? u)).join(', ') : null
    if (f === 'projects') return projects.filter((p) => p.trim()).join(', ') || null
    return `${t(TONE_CHIP[tone])} · ${t(REPLY_CHIP[about.replyIn])}`
  }
  const live = (f: QId): boolean => q > QS.indexOf(f) || (q === QS.indexOf(f) && (f === 'uses' || f === 'tone' || f === 'projects'))
  const fl = (f: string): string => 'fl' + (flash.f === f ? (flash.n % 2 ? ' fla' : ' flb') : '')

  /* ---------- house rules ---------- */

  const addOwn = (): void => {
    const v = ownDraft.trim()
    if (!v) return
    setOwn((o) => [...o, v])
    setOwnDraft('')
  }
  const activeRules = [...RULES.filter((id) => rules.includes(id)).map((id) => t(RULE_TEXT[id])), ...own]

  /* ---------- finishing ---------- */

  const finish = async (): Promise<void> => {
    const n = Math.max(1, readyRows.length)
    const pace = Math.max(80, Math.min(200, 1600 / n))
    for (let i = 0; i < n; i++) {
      setWriting(i)
      await new Promise((r) => setTimeout(r, pace))
    }
    setWriting(n)
    const r = await window.lanes.setup.finish(answers())
    if (r.ok) {
      setDone(true)
      document.documentElement.dataset.setupFinished = '1'
    } else setWriting(-1)
  }

  /* ---------- the plan, as rows ---------- */

  const roleOfName = (n: string): FolderRole | null => layout.find((l) => folderName(l.name) === n)?.role ?? null
  const describe = (i: PlanItem): string => {
    const p = i.path.replace(/\/$/, '')
    if (i.kind === 'folder') {
      const role = roleOfName(p)
      return role ? t(ROLE_NOTE[role]) : p.includes('/') || projects.some((x) => folderName(x) === p) ? t('A project, and a lane') : t('folder')
    }
    if (i.kind === 'claude') return i.act === 'section' ? t('Lanes section added') : tn(activeRules.length, '{n} house rule', '{n} house rules')
    if (i.kind === 'settings') return t('what Claude may do')
    if (i.kind === 'ui') return t('the look of the pages Claude writes')
    if (p === 'about-me.md') return t('about you')
    if (p === 'log.md') return t('what changed, by date')
    if (/^(Start here|Hier anfangen)\.md$/.test(p)) return t('how it works, and what is where')
    if (/daily\.md$/.test(p)) return t('a template for the day')
    return ''
  }
  const tagOf = (act: PlanItem['act']): { tag: string; cls: string } =>
    act === 'keep' ? { tag: t('kept'), cls: 'tg' } : act === 'make' ? { tag: t('new'), cls: 'tg new' } : { tag: t('adds'), cls: 'tg new' }
  type Row = { n: string; d: string; ic: string; sub: boolean; tag: string; tcls: string; path: string; act: string; plain?: boolean }
  const readyRows: Row[] = useMemo(() => {
    if (!plan) return []
    const out: Row[] = []
    const root = planned ? vaultName : (folder?.name ?? '')
    out.push({
      n: `${root}/`,
      d: mode === 'existing' || !freshFolder ? tn(folder?.notes ?? 0, '{n} note, untouched', '{n} notes, untouched') : t('The vault'),
      ic: IC.folder,
      sub: false,
      ...(mode === 'existing' || !freshFolder ? { tag: t('kept'), tcls: 'tg' } : { tag: t('new'), tcls: 'tg new' }),
      path: '',
      act: freshFolder ? 'make' : 'keep'
    })
    const skills = plan.items.filter((i) => i.kind === 'skill')
    for (const i of plan.items) {
      if (i.kind === 'skill') continue
      const tg = tagOf(i.act)
      out.push({ n: i.path, d: describe(i), ic: i.kind === 'folder' || i.kind === 'ui' ? IC.folder : i.kind === 'settings' ? IC.shield : IC.note, sub: true, tag: tg.tag, tcls: tg.cls, path: i.path, act: i.act })
    }
    if (skills.length) {
      const fresh = skills.filter((s) => s.act === 'make')
      const tg = tagOf(fresh.length ? 'make' : 'keep')
      const interviewOnly = skills.length === 1 && skills[0].path.includes('get-to-know-me')
      out.push({
        n: interviewOnly && mode === 'existing' ? t('First thread: getting to know you') : '.claude/skills/',
        d: interviewOnly && mode === 'existing' ? '' : tn(skills.length, '{n} routine', '{n} routines'),
        ic: interviewOnly && mode === 'existing' ? IC.thread : IC.sparkle,
        // Words, not a path: set like the rest of the sentence.
        plain: interviewOnly && mode === 'existing',
        sub: true,
        tag: tg.tag,
        tcls: tg.cls,
        path: '.claude/skills/',
        act: fresh.length ? 'make' : 'keep'
      })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, lang])

  if (!info) return <div className="su" />

  const name = skipped.name ? '' : about.name.trim()
  const dark = resolveTheme(theme) === 'dark'
  const placeShort = place === 'mac' ? t('Documents') : place === 'icloud' ? t('iCloud Drive') : place === 'dropbox' ? t('Dropbox') : t('your folder')
  const whereShort = mode === 'existing' || again ? folder?.name ?? t('your folder') : placeShort

  /* ---------- the left side: one screen per step ---------- */

  const welcome = (): React.JSX.Element => (
    <div className="su-welcome fade" style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingBottom: 20 }}>
      <div className="eb in">{again ? t('Set up again') : t('Welcome to Lanes')}</div>
      <h1 className="t hero in" data-setup-title="welcome">
        {again ? t('Set up this folder') : t('Your notes. Claude beside them.')}
      </h1>
      <p className="lead in2">
        {again
          ? t('The same steps as a first launch, on the folder Lanes has. Nothing in it is written over: what is there already is kept.')
          : t('Lanes is a Mac app for a folder of notes that you and Claude write together. Everything stays in plain files on your Mac. No account, and no cloud of its own.')}
      </p>
      <div className="paths in3">
        <button type="button" className="path main" data-setup-button="start-new" onClick={() => start('new')}>
          <span className="pi">
            <I d={IC.newv} />
          </span>
          <span>
            <b>{again ? t('The guided setup') : t('Set up a new vault')}</b>
            <span className="d">
              {again
                ? t('About five minutes: how it works, about you, house rules and permissions.')
                : t('Guided, about five minutes. Lanes shows how it works, makes the folder, learns a little about you and sets the house rules.')}
            </span>
            <span className="tag">{again ? t('Adds to this folder') : t('Best for a first start')}</span>
          </span>
          <span className="go">
            <I d={IC.arrow} />
          </span>
        </button>
        <button type="button" className="path" data-setup-button="start-existing" onClick={() => start('existing')}>
          <span className="pi">
            <I d={IC.oldv} />
          </span>
          <span>
            <b>{again ? t('Just the quick check') : t('Use my existing vault')}</b>
            <span className="d">
              {again
                ? t('About a minute: Claude, permissions and a few small files.')
                : t('About a minute. Point Lanes at the notes you already have. Nothing in them changes.')}
            </span>
            <span className="tag">{t('Obsidian, iA Writer or any folder of Markdown')}</span>
          </span>
          <span className="go">
            <I d={IC.arrow} />
          </span>
        </button>
      </div>
      <div className="wfoot in4">
        <div className="langpick">
          <span className="eb">{t('Language')}</span>
          <div className="seg" role="group" aria-label={t('Language')}>
            {(['en', 'de'] as const).map((l) => (
              <button key={l} type="button" className={lang === l ? 'on' : ''} data-setup-language={l} onClick={() => pickLanguage(l)} style={{ fontFamily: 'var(--sans)', letterSpacing: 0, fontSize: 12, padding: '0 10px' }}>
                {l === 'en' ? 'English' : 'Deutsch'}
              </button>
            ))}
          </div>
        </div>
        {again ? null : (
          <button type="button" className="lnk" data-setup-button="sample" onClick={() => void window.lanes.setup.sample()}>
            {t('Look around in a sample vault first')}
          </button>
        )}
      </div>
    </div>
  )

  const IDEAS = [
    { title: t('Your folder is the memory'), d: t('Plain Markdown files on your Mac: notes, projects, people, sources. Any app can open them, today and in twenty years.') },
    { title: t('Claude reads, writes and links'), d: t('Ask a question and Claude answers from your notes, and says which. Hand it a PDF or a meeting and it files a summary, linked to what you already know.') },
    { title: t('Rules make it yours'), d: t('One note, CLAUDE.md, tells Claude who you are, how you work and where things go. Claude reads it before every thread.') }
  ]
  const ideaScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="idea">
        {t('A wiki that writes itself with you.')}
      </h1>
      <p className="lead">{t('Claude forgets every conversation. Your folder doesn’t. So in Lanes your notes are the memory, and Claude keeps them up to date.')}</p>
      <div className="ideas">
        {IDEAS.map((x, i) => (
          <button key={i} type="button" className={'idea' + (idea === i ? ' on' : '')} aria-expanded={idea === i} data-setup-idea={i} onClick={() => setIdea(i)}>
            <span className="n">{i + 1}</span>
            <span>
              <b>{x.title}</b>
              {idea === i ? <span className="d">{x.d}</span> : null}
            </span>
          </button>
        ))}
      </div>
      <div className="shd">
        <span className="eb">{t('Every day')}</span>
      </div>
      <div className="loop">
        <div className="lp">
          <b>
            <I d={IC.inbox} />
            {t('Add')}
          </b>
          <span>{t('Drop in a source. Claude files and links it.')}</span>
        </div>
        <div className="lp">
          <b>
            <I d={IC.chat} />
            {t('Ask')}
          </b>
          <span>{t('Answers come from your notes. Good ones become notes.')}</span>
        </div>
        <div className="lp">
          <b>
            <I d={IC.broom} />
            {t('Tidy')}
          </b>
          <span>{t('Claude finds broken links, doubles and old facts.')}</span>
        </div>
      </div>
      <div className="credit">{t('This is the “LLM wiki” idea: you collect and ask, Claude writes and keeps everything linked.')}</div>
    </div>
  )

  const appMissing = auth === 'missing'
  const acct = signing ? 'waiting' : claudeReady ? 'in' : 'out'
  const claudeRows = (): React.JSX.Element => (
    <div className="card" data-setup-note={auth === 'asking' ? 'asking' : appMissing ? 'missing' : auth === null ? 'unknown' : claudeReady ? 'ready' : 'signed-out'}>
      <div className="row">
        <span className="ri">
          <I d={IC.term} />
        </span>
        <div className="rt">
          <b>{t('Claude Code')}</b>
          <span>
            {auth === 'asking'
              ? t('Looking for Claude Code…')
              : installing
                ? t('Installing… this takes about a minute.')
                : appMissing
                  ? t('Not on this Mac yet. Lanes can install it for you.')
                  : auth === null
                    ? t('Lanes couldn’t ask Claude Code. You can go on, and sign in later if a thread asks.')
                    : t('Installed')}
          </span>
          {installing ? (
            <div className="pbar">
              <i style={{ width: '60%' }} />
            </div>
          ) : null}
        </div>
        {auth === 'asking' || installing ? <span className="spin" /> : null}
        {appMissing && !installing ? (
          <button type="button" className="btn pri sm" data-setup-button="install" onClick={() => void install()}>
            {t('Install')}
          </button>
        ) : null}
        {auth !== 'asking' && !appMissing && auth !== null ? (
          <span className="okb">
            <I d={IC.check} w={2} />
            {t('Ready')}
          </span>
        ) : null}
      </div>
      <div className="row">
        <span className="ri">
          <I d={IC.user} />
        </span>
        <div className="rt">
          <b>{t('Your Claude account')}</b>
          <span>
            {appMissing || auth === 'asking'
              ? t('After Claude Code is installed.')
              : acct === 'waiting'
                ? t('Finish signing in in your browser, then come back here.')
                : acct === 'in'
                  ? typeof auth === 'object' && auth?.method
                    ? t('Signed in, with {method}', { method: auth.method })
                    : t('Signed in')
                  : t('Not signed in.')}
          </span>
        </div>
        {acct === 'out' ? (
          <button type="button" className="btn pri sm" disabled={appMissing || auth === 'asking'} data-setup-button="signin" onClick={() => void signin()}>
            {t('Sign in')}
          </button>
        ) : null}
        {acct === 'waiting' ? (
          <>
            <span className="spin" />
            <button type="button" className="btn ghost sm" onClick={() => void askAuth()}>
              {t('Check again')}
            </button>
          </>
        ) : null}
        {acct === 'in' ? (
          <span className="okb">
            <I d={IC.check} w={2} />
            {t('Ready')}
          </span>
        ) : null}
      </div>
    </div>
  )
  const claudeScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="claude">
        {t('Connect Claude.')}
      </h1>
      <p className="lead">{t('Lanes has no AI of its own. It works through Claude Code, Anthropic’s app that runs Claude on your Mac, signed in with your Claude account.')}</p>
      {claudeRows()}
      {installFailed ? (
        <div className="err">
          <I d={IC.info} />
          <span>{t('The installer stopped before it was done. You can run it in Terminal yourself; the commands are below.')}</span>
        </div>
      ) : null}
      <div className="note" style={{ marginTop: 14 }}>
        <I d={IC.info} />
        <span>{t('You need a Claude Pro or Max plan, or a Console account with API credit. Lanes itself is free and sends nothing anywhere.')}</span>
      </div>
      <div className="disc">
        <button type="button" className={showCmd || installFailed ? 'lnk open' : 'lnk'} onClick={() => setShowCmd(!showCmd)}>
          {t('What Lanes runs for this')}
          <I d={IC.chev} w={1.8} />
        </button>
        {showCmd || installFailed ? (
          <>
            <p className="small" style={{ margin: '10px 0 0' }}>
              {t('The official installer from claude.ai, then Claude Code’s own sign-in in your browser. You can also run them in Terminal yourself.')}
            </p>
            <div className="code" data-setup-command="1">
              <span className="cm"># 1 · {t('install Claude Code')}</span>
              {'\ncurl -fsSL https://claude.ai/install.sh | bash\n'}
              <span className="cm"># 2 · {t('sign in, in your browser')}</span>
              {`\n${SIGN_IN_COMMAND}`}
            </div>
            <div style={{ marginTop: 10 }}>
              <button type="button" className="btn sec sm" data-setup-button="check-again" onClick={() => void askAuth()}>
                {t('Check again')}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </div>
  )

  const folderScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="folder">
        {t('Pick a home for your notes.')}
      </h1>
      <p className="lead">{t('One folder holds everything. Claude can read and write inside it, and nowhere else. You can move it later.')}</p>
      <div className="choices">
        {PLACES.map((p) => (
          <button
            key={p.id}
            type="button"
            className={'choice' + (place === p.id ? ' on' : '')}
            data-setup-place={p.id}
            onClick={() => (p.id === 'else' ? void chooseElse(true) : setPlace(p.id))}
          >
            <span className="ci">
              <I d={p.ic} />
            </span>
            <span>
              <b>{t(p.title)}</b>
              <span className="d">{t(p.d)}</span>
              <span className="pth">
                {p.id === 'else' ? (place === 'else' && planned ? planned.shown : t('Choose…')) : `${t(p.base)} › ${vaultName}`}
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="field" style={{ marginTop: 18, maxWidth: 320 }}>
        <label htmlFor="vname">{t('Name of the vault')}</label>
        <input id="vname" className="inp" data-setup-field="vname" placeholder={t('Notes')} value={vname} onChange={(e) => setVname(e.target.value)} />
      </div>
      {placeFailed ? (
        <div className="err" data-setup-note="place-failed">
          <I d={IC.info} />
          <span>
            {place === 'else'
              ? t('There is already a folder with notes of that name there. Pick another name or another place, or use it as your existing vault.')
              : t('Lanes can’t make the vault there: the place isn’t on this Mac, or a folder with notes of that name is already there. Pick another name or another place.')}
          </span>
        </div>
      ) : null}
      {place === 'else' ? (
        <div className="tip">
          <I d={IC.info} />
          <span>{t('Give Lanes a folder of its own, not your Desktop or home folder. Claude can read everything inside the folder you pick.')}</span>
        </div>
      ) : null}
      <div style={{ marginTop: 22, display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span className="small">{t('Already have notes somewhere?')}</span>
        <button type="button" className="lnk" data-setup-button="to-existing" onClick={() => start('existing')}>
          {t('Use my existing vault instead')}
        </button>
      </div>
    </div>
  )

  const aboutScreen = (): React.JSX.Element => {
    const f = QS[q]
    const asking = q < QS.length && !typing
    return (
      <div className="fade">
        <h1 className="t" data-setup-title="about">
          {t('Tell Claude about you.')}
        </h1>
        <p className="lead">{t('Six quick questions, so the first thread already knows who it is talking to. Skip any. It all goes into one note you can edit: about-me.md.')}</p>
        <div className="chat">
          {QS.slice(0, Math.min(q, QS.length)).map((id) => {
            const v = answerOf(id)
            return (
              <div key={id} style={{ display: 'contents' }}>
                <div className="bub c">
                  <span className="who">CLAUDE</span>
                  {t(Q_TEXT[id])}
                </div>
                <div className={v ? 'bub y' : 'bub y sk'} data-setup-said={id}>
                  {v ?? t('Skipped')}
                </div>
              </div>
            )
          })}
          {typing ? (
            <div className="bub c">
              <span className="typing">
                <i />
                <i />
                <i />
              </span>
            </div>
          ) : null}
          {asking ? (
            <>
              <div className="bub c in">
                <span className="who">
                  CLAUDE · <span className="qn">{`${q + 1} / ${QS.length}`}</span>
                </span>
                {t(Q_TEXT[f])}
              </div>
              <div className="answer in2" data-setup-question={f}>
                {f === 'name' || f === 'work' ? (
                  <input
                    className="inp"
                    autoFocus
                    data-setup-field="answer"
                    aria-label={t(Q_TEXT[f])}
                    placeholder={f === 'name' ? t('Your first name') : t('e.g. I run a small design studio and write on the side')}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        commit(false)
                      }
                    }}
                  />
                ) : null}
                {f === 'always' ? (
                  <textarea
                    className="inp"
                    autoFocus
                    data-setup-field="answer"
                    aria-label={t(Q_TEXT[f])}
                    placeholder={t('e.g. I work Monday to Thursday. Never plan anything before ten.')}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault()
                        commit(false)
                      }
                    }}
                  />
                ) : null}
                {f === 'uses' ? (
                  <div className="chips">
                    {USE_CHIPS.map((u) => {
                      const on = about.uses.includes(u)
                      return (
                        <button
                          key={u}
                          type="button"
                          className={'chip' + (on ? ' on' : '')}
                          aria-pressed={on}
                          data-setup-use={u}
                          onClick={() => {
                            setAbout((a) => ({ ...a, uses: on ? a.uses.filter((x) => x !== u) : [...a.uses, u] }))
                            bump('uses')
                          }}
                        >
                          {t(USE_LABEL[u] ?? u)}
                        </button>
                      )
                    })}
                  </div>
                ) : null}
                {f === 'projects' ? (
                  <div className="projs">
                    {projects.map((p, i) => (
                      <input
                        key={i}
                        className="inp"
                        autoFocus={i === 0}
                        data-setup-field={`project-${i}`}
                        aria-label={t('Project {n}', { n: i + 1 })}
                        placeholder={i === 0 ? t('e.g. Kitchen renovation') : i === 1 ? t('e.g. The book') : t('One more, if you like')}
                        value={p}
                        onChange={(e) => {
                          const v = e.target.value
                          setProjects((ps) => ps.map((x, j) => (j === i ? v : x)))
                          bump('projects')
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                            e.preventDefault()
                            commit(false)
                          }
                        }}
                      />
                    ))}
                    <span className="small">{t('Each becomes a project folder and a lane, so its threads stay together.')}</span>
                  </div>
                ) : null}
                {f === 'tone' ? (
                  <>
                    <div className="eb" style={{ marginBottom: 6 }}>
                      {t('Length')}
                    </div>
                    <div className="chips">
                      {(['short', 'fit', 'long'] as Tone[]).map((x) => (
                        <button
                          key={x}
                          type="button"
                          className={'chip' + (tone === x ? ' on' : '')}
                          data-setup-length={x}
                          onClick={() => {
                            setTone(x)
                            bump('tone')
                          }}
                        >
                          {t(TONE_CHIP[x])}
                        </button>
                      ))}
                    </div>
                    <div className="eb" style={{ margin: '12px 0 6px' }}>
                      {t('Language')}
                    </div>
                    <div className="chips">
                      {(['mine', 'en', 'de'] as const).map((x) => (
                        <button
                          key={x}
                          type="button"
                          className={'chip' + (about.replyIn === x ? ' on' : '')}
                          data-setup-reply={x}
                          onClick={() => {
                            setAbout((a) => ({ ...a, replyIn: x }))
                            bump('tone')
                          }}
                        >
                          {t(REPLY_CHIP[x])}
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                <div className="arow">
                  <button type="button" className="btn pri sm" data-setup-button="answer" onClick={() => commit(false)}>
                    {t('Next')}
                    <I d={IC.arrow} w={1.8} />
                  </button>
                  <button type="button" className="btn ghost sm" data-setup-button="skip" onClick={() => commit(true)}>
                    {t('Skip')}
                  </button>
                </div>
              </div>
            </>
          ) : null}
          {q >= QS.length && !typing ? (
            <>
              <div className="bub c in">
                <span className="who">CLAUDE</span>
                {name
                  ? t('Thanks, {name}. Shall I ask a few deeper questions in your first thread? It takes about ten minutes and makes my answers much better.', { name })
                  : t('Thanks. Shall I ask a few deeper questions in your first thread? It takes about ten minutes and makes my answers much better.')}
              </div>
              {interview === null ? (
                <div className="arow in2" style={{ display: 'flex', gap: 8, alignSelf: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn pri sm"
                    data-setup-button="interview-yes"
                    onClick={() => {
                      setInterview(true)
                      bump('int')
                    }}
                  >
                    {t('Yes, after setup')}
                  </button>
                  <button
                    type="button"
                    className="btn sec sm"
                    data-setup-button="interview-no"
                    onClick={() => {
                      setInterview(false)
                      bump('int')
                    }}
                  >
                    {t('Not now')}
                  </button>
                </div>
              ) : (
                <>
                  <div className="bub y">{interview ? t('Yes, interview me after setup.') : t('Not now.')}</div>
                  <div style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                    <button type="button" className="lnk" onClick={restart}>
                      {t('Start over')}
                    </button>
                  </div>
                </>
              )}
            </>
          ) : null}
        </div>
      </div>
    )
  }

  const rulesScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="rules">
        {t('Set the house rules.')}
      </h1>
      <p className="lead">{t('How Claude should treat your notes. These become plain sentences in CLAUDE.md, the note Claude reads first. Change them any time.')}</p>
      <div className="shd" style={{ marginTop: 0 }}>
        <span className="eb">{t('Rules')}</span>
      </div>
      <div>
        {RULES.map((id) => {
          const on = rules.includes(id)
          return (
            <div key={id} className="trow">
              <span className="tt">{t(RULE_TEXT[id])}</span>
              <button
                type="button"
                className={'tog' + (on ? ' on' : '')}
                role="switch"
                aria-checked={on}
                aria-label={t(RULE_TEXT[id])}
                data-setup-rule={id}
                data-on={on ? '1' : '0'}
                onClick={() => setRules((r) => (on ? r.filter((x) => x !== id) : [...r, id]))}
              />
            </div>
          )
        })}
        {own.map((o, i) => (
          <div key={i} className="trow">
            <span className="tt">{o}</span>
            <button type="button" className="tog on" role="switch" aria-checked="true" aria-label={o} onClick={() => setOwn((x) => x.filter((_, j) => j !== i))} />
          </div>
        ))}
      </div>
      <div className="addr">
        <input
          className="inp"
          data-setup-field="own"
          aria-label={t('Add a rule of your own')}
          placeholder={t('e.g. Dates as 16 Dec 2026')}
          value={ownDraft}
          onChange={(e) => setOwnDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              addOwn()
            }
          }}
          style={{ height: 36 }}
        />
        <button type="button" className="btn sec sm" style={{ height: 36 }} data-setup-button="add-rule" onClick={addOwn}>
          {t('Add')}
        </button>
      </div>
      {freshFolder ? (
        <>
          <div className="shd">
            <span className="eb">{t('Folders to start with')}</span>
          </div>
          <div className="chips">
            {(['simple', 'projects', 'research'] as LayoutId[]).map((x) => (
              <button key={x} type="button" className={'chip' + (layoutId === x ? ' on' : '')} data-setup-layout={x} data-on={layoutId === x ? '1' : '0'} onClick={() => setLayoutId(x)}>
                {t(LAYOUT_LABEL[x])}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <div className="shd">
        <span className="eb">{t('Routines you can ask for by name')}</span>
      </div>
      <div>
        {ROUTINES.map((s) => {
          const on = routinesOn.includes(s.id)
          return (
            <div key={s.id} className="trow">
              <span className="tt">
                {t(s.label)}
                <small>{t(s.note)}</small>
              </span>
              <button
                type="button"
                className={'tog' + (on ? ' on' : '')}
                role="switch"
                aria-checked={on}
                aria-label={t(s.label)}
                data-setup-skill={s.id}
                data-on={on ? '1' : '0'}
                onClick={() => setRoutines(on ? routinesOn.filter((x) => x !== s.id) : [...routinesOn, s.id])}
              />
            </div>
          )
        })}
        {folder?.ui ? null : (
          <div className="trow">
            <span className="tt">
              {t('Pages in the Lanes look')}
              <small>{t('A ui/ folder, so the pages Claude writes look like Lanes.')}</small>
            </span>
            <button
              type="button"
              className={'tog' + (lanesUi ? ' on' : '')}
              role="switch"
              aria-checked={lanesUi}
              aria-label={t('Pages in the Lanes look')}
              data-setup-lanes-ui="1"
              data-on={lanesUi ? '1' : '0'}
              onClick={() => setLanesUi(!lanesUi)}
            />
          </div>
        )}
      </div>
    </div>
  )

  const macCard = (withExtras: boolean): React.JSX.Element => (
    <>
      <div className="macrow">
        <span className="ri">
          <I d={IC.folder} />
        </span>
        <div className="rt">
          <b>
            {t('Access to your folder')}
            <span className="opt">{t('Needed')}</span>
          </b>
          <span>
            {macF === 'denied'
              ? t('macOS said no. Allow Lanes in System Settings › Privacy & Security › Files and Folders.')
              : t('So Lanes and Claude can open the notes in {where}.', { where: whereShort })}
          </span>
        </div>
        {macF === 'yes' ? (
          <span className="okb">
            <I d={IC.check} w={2} />
            {t('Allowed')}
          </span>
        ) : (
          <button type="button" className="btn pri sm" data-setup-button="mac-folder" onClick={() => void window.lanes.setup.access().then((ok) => setMacF(ok ? 'yes' : 'denied'))}>
            {t('Allow…')}
          </button>
        )}
      </div>
      {withExtras ? (
        <>
          <div className="macrow">
            <span className="ri">
              <I d={IC.bell} />
            </span>
            <div className="rt">
              <b>
                {t('Notifications')}
                <span className="opt">{t('Optional')}</span>
              </b>
              <span>{t('A quiet note when a long thread or a scheduled run is done.')}</span>
            </div>
            {macN === 'no' ? (
              <>
                <button type="button" className="btn ghost sm" onClick={() => setMacN('skip')}>
                  {t('Not now')}
                </button>
                <button
                  type="button"
                  className="btn sec sm"
                  data-setup-button="mac-notify"
                  onClick={() =>
                    void window.lanes.setup
                      .notify(t('Lanes can tell you when a thread is done'), t('This is how it looks. macOS asks once whether that is all right.'))
                      .then(() => setMacN('asked'))
                  }
                >
                  {t('Allow…')}
                </button>
              </>
            ) : macN === 'asked' ? (
              <span className="okb">
                <I d={IC.check} w={2} />
                {t('Asked')}
              </span>
            ) : (
              <span className="small">{t('Skipped')}</span>
            )}
          </div>
          <div className="macrow">
            <span className="ri">
              <I d={IC.key} />
            </span>
            <div className="rt">
              <b>
                {t('Keychain, later')}
                <span className="opt">{t('Just so you know')}</span>
              </b>
              <span>{t('Only if you link your iPhone or a voice: macOS asks once to keep a key. Click Always Allow.')}</span>
            </div>
          </div>
        </>
      ) : null}
    </>
  )

  const permsScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="perms">
        {t('Decide what Claude may do.')}
      </h1>
      <p className="lead">{t('Claude works with real files, so it asks before it does certain things. Choose how often. You can change this later, for one thread or for all.')}</p>
      <div className="levels">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            className={'lvl' + (level === l.id && !custom ? ' on' : '')}
            data-setup-level={l.id}
            data-on={level === l.id ? '1' : '0'}
            onClick={() => {
              setLevel(l.id)
              setOver({})
            }}
          >
            <span className="li">
              <I d={l.ic} />
            </span>
            <b>{t(l.title)}</b>
            <span className="d">{t(l.d)}</span>
            {l.id === 'standard' ? <span className="rec">{t('Recommended')}</span> : null}
          </button>
        ))}
      </div>
      <div className="shd">
        <span className="eb">{t('In detail')}</span>
        {custom ? <span className="small">{t('Your own mix')}</span> : null}
      </div>
      <div>
        {ROWS.map((r) => {
          const v = perm(r.id)
          return (
            <div key={r.id} className="prow2" data-setup-perm={r.id} data-value={v}>
              <I d={r.ic} cls="pi" />
              <span className="pt">{t(r.label)}</span>
              <div className="pseg" role="group" aria-label={t(r.label)}>
                {r.opts.map((o) => (
                  <button
                    key={o}
                    type="button"
                    className={v === o ? 'on' : ''}
                    disabled={r.opts.length === 1}
                    data-setup-perm-value={o}
                    onClick={() => {
                      if (r.id === 'edit') {
                        if (o === 'ask' && level !== 'guarded') setLevel('guarded')
                        if (o === 'free' && level === 'guarded') setLevel('standard')
                      } else if (r.id !== 'read' && r.id !== 'outside') setOver((x) => ({ ...x, [r.id]: o }))
                    }}
                  >
                    <i className={'d-' + o} />
                    {t(VAL_LABEL[o])}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="shd">
        <span className="eb">{t('Your Mac will ask too')}</span>
      </div>
      <p className="small" style={{ margin: '-4px 0 10px' }}>
        {t('macOS guards some things itself. Allow them now and they won’t interrupt you later.')}
      </p>
      <div className="card">{macCard(true)}</div>
    </div>
  )

  const readyScreen = (): React.JSX.Element => {
    const busy = writing >= 0 && !done
    return (
      <div className="fade">
        {done ? (
          <div className="donebig">
            <i>
              <I d={IC.check} w={2.2} />
            </i>
          </div>
        ) : null}
        <h1 className="t" data-setup-title="ready">
          {done ? (name ? t('Done. Welcome, {name}.', { name }) : t('Done. Welcome to Lanes.')) : t('Ready when you are.')}
        </h1>
        <p className="lead">
          {done
            ? t('Your vault is ready. Lanes opens it now, and your first thread is waiting.')
            : busy && writing < readyRows.length
              ? t('Writing {f}…', { f: readyRows[writing].n })
              : busy
                ? t('Opening Lanes…')
                : mode === 'existing'
                  ? t('This is all Lanes adds. Everything else in your vault stays as it is.')
                  : t('This is everything Lanes will create. Nothing exists yet; it is all written when you press Set up.')}
        </p>
        {plan === null ? (
          <div className="small" data-setup-plan-wait="1">
            <span className="spin" style={{ width: 12, height: 12, verticalAlign: '-2px', marginRight: 8 }} />
            {t('Working out what to write…')}
          </div>
        ) : (
          <div className="wl" data-setup-plan="1">
            {readyRows.map((w, i) => {
              const isDone = done || writing > i
              const isNow = writing === i && !done
              return (
                <div key={w.n + i} className={'wr' + (w.sub ? ' sub' : '') + (isDone ? ' dn' : isNow ? ' nw' : '')} data-setup-item={w.path || undefined} data-act={w.act}>
                  <span className="wi">
                    {isDone ? <I d={IC.check} w={2.4} /> : isNow ? <span className="spin" style={{ width: 10, height: 10, borderWidth: 1.5 }} /> : <I d={w.ic} w={1.8} />}
                  </span>
                  <span className={w.plain ? 'wn plain' : 'wn'}>{w.n}</span>
                  <small>{w.d}</small>
                  <span className={w.tcls}>{w.tag}</span>
                </div>
              )
            })}
          </div>
        )}
        {mode === 'new' && !done ? (
          <>
            <div className="shd">
              <span className="eb">{t('Look')}</span>
            </div>
            <div className="lookrow">
              <div className="seg" role="group" aria-label={t('Look')}>
                {(
                  [
                    ['auto', t('Like the Mac')],
                    ['light', t('Light')],
                    ['dark', t('Dark')]
                  ] as [ThemeId, string][]
                ).map(([id, label]) => (
                  <button key={id} type="button" className={theme === id ? 'on' : ''} data-setup-theme={id} onClick={() => setTheme(id)} style={{ fontFamily: 'var(--sans)', letterSpacing: 0, fontSize: 12, padding: '0 10px' }}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </div>
    )
  }

  const vaultApp = (v: FoundVault): string => (v.app === 'obsidian' ? t('Obsidian vault') : v.app === 'claude' ? t('Has a CLAUDE.md') : t('Markdown'))
  const vaultWhere = (v: FoundVault): string =>
    v.where === 'icloud' ? t('iCloud Drive') : v.where === 'dropbox' ? t('Dropbox') : v.where === 'cloud' ? t('Cloud folder') : t('On this Mac')
  const fpickScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="fpick">
        {t('Use your vault.')}
      </h1>
      <p className="lead">{t('Lanes works with the notes you already have. It reads them where they are and changes nothing unless you ask.')}</p>
      <div className="shd" style={{ marginTop: 0 }}>
        <span className="eb">{t('Found on this Mac')}</span>
      </div>
      {vaults === null ? (
        <div className="card">
          <div className="row">
            <span className="ri">
              <I d={IC.search} />
            </span>
            <div className="rt">
              <b>{t('Look for vaults on this Mac')}</b>
              <span>{t('Lanes looks in Documents, iCloud Drive and Dropbox. macOS may ask once for each; that is this look.')}</span>
            </div>
            {looking ? (
              <span className="spin" />
            ) : (
              <button type="button" className="btn pri sm" data-setup-button="look" onClick={() => void lookForVaults()}>
                {t('Look')}
              </button>
            )}
          </div>
        </div>
      ) : null}
      <div className="vlist" style={{ marginTop: vaults === null ? 10 : 0 }}>
        {(vaults ?? []).map((v, i) => (
          <button key={v.path} type="button" className={'choice' + (chosen === i ? ' on' : '')} data-setup-vault={i} onClick={() => void chooseVault(i)}>
            <span className="ci">
              <I d={v.where === 'dropbox' ? IC.sync : v.where === 'mac' ? IC.mac : IC.cloud} />
            </span>
            <span>
              <b>{v.name}</b>
              <span className="d">{`${vaultWhere(v)} · ${tn(v.notes, '{n} note', '{n} notes')} · ${vaultApp(v)}`}</span>
              <span className="pth">{v.shown}</span>
            </span>
          </button>
        ))}
        {vaults !== null && vaults.length === 0 ? <div className="empty-found">{t('No vaults found in the usual places. Choose yours in Finder.')}</div> : null}
        <button type="button" className={'choice' + (chosen === 'other' ? ' on' : '')} data-setup-button="pick" onClick={() => void pickOther()}>
          <span className="ci">
            <I d={IC.dots} />
          </span>
          <span>
            <b>{chosen === 'other' && folder ? folder.name : t('Another folder…')}</b>
            <span className="d">{chosen === 'other' && folder ? folder.shown : t('Choose it in Finder.')}</span>
          </span>
        </button>
      </div>
      {folder ? (
        <>
          <div className="shd">
            <span className="eb">{t('What Lanes found')}</span>
          </div>
          <div className="found" data-setup-note="folder">
            {foundLines(folder).map((l, i) => (
              <div key={i} className="fnd">
                <I d={l.ok ? IC.check : l.info ? IC.info : IC.dots} w={l.ok ? 2 : 1.8} cls={l.ok ? 'y' : 'n'} />
                {l.text}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )

  const fcheckScreen = (): React.JSX.Element => (
    <div className="fade">
      <h1 className="t" data-setup-title="fcheck">
        {t('One quick check.')}
      </h1>
      <p className="lead">{t('Claude, permissions, and whether Lanes may add a few small files. Everything else stays exactly as it is.')}</p>
      {claudeReady ? (
        <div className="card quick" data-setup-note="ready">
          <div className="qr">
            <span className="ri">
              <I d={IC.term} />
            </span>
            <div className="rt">
              <b>{t('Claude Code')}</b>
              <span>{typeof auth === 'object' && auth?.method ? t('Installed and signed in, with {method}.', { method: auth.method }) : t('Installed and signed in.')}</span>
            </div>
            <span className="okb">
              <I d={IC.check} w={2} />
              {t('Ready')}
            </span>
          </div>
        </div>
      ) : (
        claudeRows()
      )}
      <div className="card quick" style={{ marginTop: 10 }}>
        <div className="qr" style={{ flexWrap: 'wrap' }}>
          <span className="ri">
            <I d={IC.shield} />
          </span>
          <div className="rt">
            <b>{t('What Claude may do')}</b>
            <span>{t(LEVELS.find((l) => l.id === level)?.d ?? '')}</span>
          </div>
        </div>
        <div className="qr" style={{ paddingTop: 0 }}>
          <div className="seg" role="group" aria-label={t('What Claude may do')} style={{ marginLeft: 44 }}>
            {LEVELS.map((l) => (
              <button
                key={l.id}
                type="button"
                className={level === l.id ? 'on' : ''}
                data-setup-level={l.id}
                onClick={() => {
                  setLevel(l.id)
                  setOver({})
                }}
                style={{ fontFamily: 'var(--sans)', letterSpacing: 0, fontSize: 12, padding: '0 10px' }}
              >
                {t(l.title)}
              </button>
            ))}
          </div>
        </div>
        {macCard(false)}
      </div>
      <div className="shd">
        <span className="eb">{t('Add to your vault, if you like')}</span>
      </div>
      <div>
        {(
          [
            ['perm', t('A permission file, so Claude stops asking about every note'), t('.claude/settings.json, Claude Code’s own format. Works in Terminal too.'), true],
            ['section', t('A short Lanes section in CLAUDE.md'), t('How threads, lanes and pages work. Your own words stay; the section sits between markers.'), false],
            ['interview', t('Let Claude get to know me in the first thread'), t('Ten minutes of questions. Claude writes what it learns into about-me.md.'), false]
          ] as [keyof typeof fo, string, string, boolean][]
        ).map(([id, l, d, rec]) => (
          <button key={id} type="button" className={'cbx' + (fo[id] ? ' on' : '')} role="checkbox" aria-checked={fo[id]} data-setup-fo={id} data-on={fo[id] ? '1' : '0'} onClick={() => setFo((x) => ({ ...x, [id]: !x[id] }))}>
            <span className="bx">{fo[id] ? <I d={IC.check} w={2.6} /> : null}</span>
            <span className="rt">
              <b>
                {l}
                {rec ? <span className="rec">{t('Recommended')}</span> : null}
              </b>
              <span className="d">{d}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )

  function foundLines(f: FolderLook): { ok: boolean; info?: boolean; text: string }[] {
    const out: { ok: boolean; info?: boolean; text: string }[] = []
    out.push({ ok: true, text: tn(f.notes, '{n} note in Markdown', '{n} notes in Markdown') })
    if (f.claudeMd) out.push({ ok: true, text: t('CLAUDE.md, so Claude already has rules here') })
    if (f.skills.length) out.push({ ok: true, text: tn(f.skills.length, '{n} skill in .claude/skills', '{n} skills in .claude/skills') })
    if (f.settings) out.push({ ok: true, text: t('A Claude Code permission file, kept as it is') })
    out.push({ ok: true, text: t('[[Links]] and front matter: Lanes reads both') })
    if (f.obsidian) out.push({ ok: false, info: true, text: t('Obsidian settings: Lanes leaves them alone') })
    if (!f.aboutMe) out.push({ ok: false, text: t('No about-me.md yet') })
    return out
  }

  /* ---------- the right side: the stage ---------- */

  const NODES = [
    { id: 'k', x: 30, y: 30, l: t('Kitchen plan'), big: true },
    { id: 'g', x: 72, y: 20, l: t('Garden') },
    { id: 's', x: 66, y: 62, l: t('Studio'), big: true },
    { id: 'l', x: 22, y: 78, l: 'Lena' },
    { id: 'i', x: 88, y: 84, l: t('Ideas') },
    { id: 'b', x: 44, y: 54, l: t('Budget 2027') }
  ]
  const EDGES = [
    ['k', 'g'],
    ['k', 'b'],
    ['b', 's'],
    ['s', 'i'],
    ['s', 'l'],
    ['l', 'k'],
    ['g', 's']
  ]
  const nodeAt = (id: string): { x: number; y: number } => NODES.find((n) => n.id === id) ?? { x: 0, y: 0 }

  const stage = (): React.JSX.Element | null => {
    switch (step) {
      case 'welcome':
        return (
          <div className="wst">
            <div className="mini in2" style={{ marginTop: 0 }}>
              <div className="mt">
                <i />
                <i />
                <i />
                <span>
                  <I d={IC.lanes} w={2} />
                  Lanes
                </span>
              </div>
              <div className="mb">
                <div className="mth">
                  <div className="eb" style={{ fontSize: 9 }}>
                    THREAD
                  </div>
                  <div className="yb">{t('What did we decide about the kitchen?')}</div>
                  <div>
                    <div className="tool">{lang === 'de' ? 'READ projekte/kuechenplan.md' : 'READ projects/kitchen-plan.md'}</div>
                    <div className="cb in3" style={{ marginTop: 6 }}>
                      {t('Oak worktop, oiled. The tiles wait until May, when the budget is clearer.')}
                    </div>
                    <div className="src in4">
                      <span className="hot">
                        <I d={IC.note} w={2} />
                        {t('Kitchen plan')}
                      </span>
                      <span>
                        <I d={IC.note} w={2} />
                        {t('Call, 12 March')}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mno">
                  <div className="eb" style={{ fontSize: 9 }}>
                    NOTE
                  </div>
                  <h4>{t('Kitchen plan')}</h4>
                  <div className="ln" style={{ width: '92%' }} />
                  <div className="ln" style={{ width: '74%' }} />
                  <div className="hl">{t('Worktop: oak, oiled. Tiles: after May.')}</div>
                  <div className="ln" style={{ width: '86%' }} />
                  <div className="ln" style={{ width: '60%' }} />
                  <div className="ln" style={{ width: '78%' }} />
                </div>
              </div>
            </div>
            <div className="facts in3">
              <div className="fact">
                <b>
                  <I d={IC.note} />
                  {t('Plain files')}
                </b>
                <span>{t('Markdown you own, readable by any app.')}</span>
              </div>
              <div className="fact">
                <b>
                  <I d={IC.chat} />
                  {t('Your Claude')}
                </b>
                <span>{t('Runs on your own Claude plan, through Claude Code.')}</span>
              </div>
              <div className="fact">
                <b>
                  <I d={IC.eye} />
                  {t('Nothing hidden')}
                </b>
                <span>{t('Every change Claude makes is a file you can see.')}</span>
              </div>
            </div>
            <div className="cap" style={{ marginTop: 18, paddingTop: 0 }}>
              {t('Ask in a thread on the left. Claude answers from the notes on the right, says which ones, and keeps them up to date.')}
            </div>
          </div>
        )
      case 'idea': {
        const showNew = idea === 1
        return (
          <div className="lay">
            <div className={idea === 1 ? 'layer hi' : 'layer lo'}>
              <div className="lh">
                <span className="eb">{t('Sources')}</span>
                <small>{t('You collect · Claude only reads')}</small>
              </div>
              <div className="tiles">
                <span className="tile">
                  <I d={IC.src} />
                  Interview.pdf
                </span>
                <span className="tile">
                  <I d={IC.globe} />
                  {t('Article · web')}
                </span>
                <span className="tile">
                  <I d={IC.interview} />
                  {t('Meeting notes')}
                </span>
              </div>
            </div>
            <div className={idea === 1 ? 'flow act' : 'flow'}>
              <I d="M12 4v16 M6 14l6 6l6-6" />
              {t('Claude reads, summarises, files')}
            </div>
            <div className={idea === 2 ? 'layer lo' : 'layer hi'}>
              <div className="lh">
                <span className="eb">{t('Your wiki')}</span>
                <small>{t('Claude writes · you edit')}</small>
              </div>
              <div className="graph">
                <svg className="gl" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {EDGES.map(([a, b], i) => (
                    <line key={i} x1={nodeAt(a).x} y1={nodeAt(a).y} x2={nodeAt(b).x} y2={nodeAt(b).y} vectorEffect="non-scaling-stroke" />
                  ))}
                  {showNew ? (
                    <>
                      <line className="nw" x1={58} y1={90} x2={22} y2={78} vectorEffect="non-scaling-stroke" />
                      <line className="nw" x1={58} y1={90} x2={44} y2={54} vectorEffect="non-scaling-stroke" />
                    </>
                  ) : null}
                </svg>
                {NODES.map((n) => (
                  <span key={n.id} className={'gn' + (n.big ? ' big' : '')} style={{ left: `${n.x}%`, top: `${n.y}%` }}>
                    <i />
                    {n.l}
                  </span>
                ))}
                {showNew ? (
                  <span className="gn nw" style={{ left: '58%', top: '90%' }}>
                    <i />
                    {t('Meeting, 12 March')}
                  </span>
                ) : null}
              </div>
            </div>
            <div className={idea === 2 ? 'flow act' : 'flow'}>
              <I d="M12 20V4 M6 10l6-6l6 6" />
              {t('Claude follows the rules')}
            </div>
            <div className={idea === 2 ? 'layer hi' : 'layer lo'}>
              <div className="lh">
                <span className="eb">{t('Rules')}</span>
                <small>{t('Read before every thread')}</small>
              </div>
              <div className="tiles">
                <span className="tile mdf">
                  <I d={IC.note} />
                  CLAUDE.md
                </span>
                <span className="tile mdf">
                  <I d={IC.user} />
                  about-me.md
                </span>
              </div>
            </div>
          </div>
        )
      }
      case 'claude': {
        const codeOk = auth !== 'asking' && !appMissing && auth !== null
        const st = (on: boolean, wait: boolean, lab: string): React.JSX.Element => (
          <span className={'st' + (on ? ' ok' : wait ? ' wait' : '')}>
            <i />
            {lab}
          </span>
        )
        return (
          <>
            <div className="chain" style={{ marginTop: 'auto' }}>
              <div className="cn">
                <span className="ri">
                  <I d={IC.user} />
                </span>
                <div className="rt">
                  <b>{t('You')}</b>
                  <span>{t('on this Mac')}</span>
                </div>
                {st(true, false, t('Ready'))}
              </div>
              <div className="cl on" />
              <div className="cn">
                <span className="ri">
                  <I d={IC.lanes} />
                </span>
                <div className="rt">
                  <b>Lanes</b>
                  <span>{t('your notes and threads')}</span>
                </div>
                {st(true, false, t('Ready'))}
              </div>
              <div className={codeOk ? 'cl on' : 'cl'} />
              <div className={'cn' + (codeOk ? '' : ' off')}>
                <span className="ri">
                  <I d={IC.term} />
                </span>
                <div className="rt">
                  <b>Claude Code</b>
                  <span>{t('runs Claude in your folder')}</span>
                </div>
                {st(codeOk, installing || auth === 'asking', codeOk ? t('Ready') : installing || auth === 'asking' ? t('Waiting') : t('Missing'))}
              </div>
              <div className={claudeReady ? 'cl on' : 'cl'} />
              <div className={'cn' + (claudeReady ? '' : ' off')}>
                <span className="ri">
                  <I d={IC.chat} />
                </span>
                <div className="rt">
                  <b>Claude</b>
                  <span>{t('your account, at Anthropic')}</span>
                </div>
                {st(claudeReady, signing, claudeReady ? t('Ready') : signing ? t('Waiting') : t('Signed out'))}
              </div>
            </div>
            <div className="priv" style={{ marginBottom: 'auto' }}>
              <b>
                <I d={IC.lock} />
                {t('What leaves your Mac')}
              </b>
              <p>{t('Only what Claude reads in a thread goes to Anthropic, as in any Claude chat. Lanes adds no account, no tracking and no server of its own.')}</p>
            </div>
          </>
        )
      }
      case 'folder': {
        const cur = PLACES.find((p) => p.id === place) ?? PLACES[0]
        return (
          <>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="fz">
                <span className="fzl">{t('Claude works inside this line')}</span>
                <div className="fbig">
                  <svg className="fi" viewBox="0 0 76 62" fill="none" aria-hidden="true">
                    <path d="M4 12a6 6 0 0 1 6-6h17l6 7h33a6 6 0 0 1 6 6v31a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="var(--chip)" stroke="currentColor" strokeWidth="1.6" />
                    <path d="M4 22h68" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
                  </svg>
                  <div style={{ minWidth: 0 }}>
                    <b>{vaultName}</b>
                    <span className="pth" data-setup-planned="1">
                      {planned ? planned.shown : place === 'else' ? t('Choose…') : `${t(cur.base)} › ${vaultName}`}
                    </span>
                    <span className="badge">
                      <I d={cur.ic} w={1.8} />
                      {place === 'else' ? t('Your choice') : t(cur.title)}
                    </span>
                  </div>
                </div>
                <div className="fin">
                  {layout
                    .filter((l) => l.role !== 'templates')
                    .slice(0, 5)
                    .map((l) => (
                      <span key={l.role} className="tile">
                        <I d={IC.folder} />
                        {l.name}
                      </span>
                    ))}
                </div>
              </div>
              <div className="fout">
                <span className="eb">{t('Outside · Claude can’t see these')}</span>
                <div className="tiles">
                  {[t('Desktop'), t('Downloads'), t('Photos'), t('Mail'), t('Passwords')].map((x) => (
                    <span key={x} className="tile">
                      <I d={IC.noentry} />
                      {x}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="cap">{t('Lanes makes the folder on the last step. Until then nothing exists on disk.')}</div>
          </>
        )
      }
      case 'about': {
        const uses = live('uses') && !skipped.uses ? about.uses.map((u) => t(USE_LABEL[u] ?? u)) : []
        const ps = live('projects') && !skipped.projects ? projects.filter((p) => p.trim()) : []
        const shown = (f: QId, v: string | null): React.JSX.Element =>
          live(f) && v ? <p className={fl(f)}>{v}</p> : <p className="ph">…</p>
        return (
          <>
            <div className="shead">
              <span className="live">
                <i />
                {t('Writing as you answer')}
              </span>
            </div>
            <div className="doc" style={{ flex: 1 }}>
              <div className="dh">
                <I d={IC.note} />
                <b>about-me.md</b>
                <span className="nb">{t('new')}</span>
              </div>
              <div className="dbd">
                <h3>{t('About me')}</h3>
                <h5>{t('Name')}</h5>
                {shown('name', skipped.name ? null : about.name)}
                <h5>{t('What I do')}</h5>
                {shown('work', skipped.work ? null : about.work)}
                <h5>{t('What I use Lanes for')}</h5>
                {uses.length ? (
                  <ul className={fl('uses')}>
                    {uses.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="ph">…</p>
                )}
                <h5>{t('Working on')}</h5>
                {ps.length ? (
                  <ul className={fl('projects')}>
                    {ps.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="ph">…</p>
                )}
                <h5>{t('How Claude should answer')}</h5>
                {shown('tone', skipped.tone ? null : t('{tone}, {lang}.', { tone: t(TONE_LINE[tone]), lang: t(REPLY_LINE[about.replyIn]) }))}
                <h5>{t('Always keep in mind')}</h5>
                {shown('always', skipped.always ? null : about.always)}
                {interview ? (
                  <>
                    <h5>{t('Coming up')}</h5>
                    <p className={fl('int')}>{t('Claude interviews me in the first thread and adds what it learns here.')}</p>
                  </>
                ) : null}
              </div>
            </div>
            <div className="cap">{t('Claude reads this note before every thread. Change it any time; it is a plain file.')}</div>
          </>
        )
      }
      case 'rules':
        return (
          <>
            <div className="doc" style={{ flex: '1 1 auto' }}>
              <div className="dh">
                <I d={IC.note} />
                <b>CLAUDE.md</b>
                <span className="nb">{folder?.claudeMd ? t('adds') : t('new')}</span>
              </div>
              <div className="dbd">
                <p style={{ color: 'var(--mute)', fontSize: 12, marginBottom: 10 }}>{t('Claude reads this first in every thread.')}</p>
                <h5>{t('Who I am')}</h5>
                <p>{t('See about-me.md.')}</p>
                <h5>{t('How to work here')}</h5>
                <ul>
                  {activeRules.map((r, i) => (
                    <li key={r + i} className="fade">
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            {freshFolder ? (
              <div className="tree">
                {layout.map((f) => (
                  <div key={f.role} className="tr fade">
                    <I d={IC.folder} />
                    {f.name}
                    <small>{t(ROLE_NOTE[f.role])}</small>
                  </div>
                ))}
              </div>
            ) : null}
            <div className="cap">{t('CLAUDE.md is a note like any other. Lanes adds its part between two markers, so a second setup never overwrites your own words.')}</div>
          </>
        )
      case 'perms': {
        const chips = (want: Val): React.JSX.Element[] =>
          ROWS.filter((r) => perm(r.id) === want).map((r) => (
            <span key={r.id} className="pch">
              <I d={r.ic} />
              {t(r.label)}
            </span>
          ))
        return (
          <>
            <div className="rings">
              <div className="ring r3">
                <div className="rl">
                  <i className="d-never" />
                  <span className="eb">{t('Never')}</span>
                  <small>{t('Blocked for every thread')}</small>
                </div>
                <div className="pc">{chips('never')}</div>
                <div className="ring r2">
                  <div className="rl">
                    <i className="d-ask" />
                    <span className="eb">{t('Asks first')}</span>
                    <small>{t('One click in the thread')}</small>
                  </div>
                  <div className="pc">{chips('ask')}</div>
                  <div className="ring r1">
                    <div className="rl">
                      <i className="d-free" />
                      <span className="eb">{t('Free')}</span>
                      <small>{t('Claude just does it')}</small>
                    </div>
                    <div className="pc">{chips('free')}</div>
                  </div>
                </div>
              </div>
            </div>
            {askMini()}
            <div className="sfile">
              {t('Saved in Claude Code’s own permission file, so it holds in every thread:')}
              <code>.claude/settings.json</code>
            </div>
          </>
        )
      }
      case 'ready': {
        // The vault at a glance: its top-level folders and the files that matter, not every project folder.
        const kept: Row[] =
          freshFolder || !folder
            ? []
            : folder.folders.slice(0, 9).map((f) => ({ n: `${f}/`, d: '', ic: IC.folder, sub: true, tag: '', tcls: '', path: f, act: 'keep' }))
        const tiles = [...kept, ...readyRows.slice(1).filter((x) => x.n.startsWith('.') || !/\/./.test(x.n))]
        const n = Math.max(1, readyRows.length)
        return (
          <>
            <div className="shead">
              <span className="eb">{t('The vault')}</span>
              {done ? (
                <span className="live" style={{ color: 'var(--ok)' }}>
                  {t('Written')}
                </span>
              ) : (
                <span className="eb">{t('Planned')}</span>
              )}
            </div>
            <div className="vg">
              <div className="vgrid">
                {tiles.map((x, i) => {
                  const written = done || (writing >= 0 && i - kept.length + 1 < Math.round((writing / n) * readyRows.length))
                  const isKept = x.act === 'keep'
                  const md = !x.n.endsWith('/') || x.n.startsWith('.')
                  return (
                    <div key={x.n + i} className={'vf' + (md ? ' md' : '') + (isKept || written ? '' : ' pl dash') + (written && !done && !isKept ? ' hot' : '')}>
                      <I d={x.ic} />
                      <b>{x.n.replace(/\/$/, '')}</b>
                      <span>{x.d}</span>
                    </div>
                  )
                })}
              </div>
            </div>
            <div className="cap">
              {mode === 'existing'
                ? t('On the next launch Lanes opens this vault. Settings › Set up again runs this once more without touching your notes.')
                : t('On the next launch Lanes opens this vault. Settings › Set up again runs this once more without touching your notes.')}
            </div>
          </>
        )
      }
      case 'fpick':
        return folder ? (
          <>
            <div className="shead">
              <span className="eb">{t('Read in place')}</span>
            </div>
            <div className="fz" style={{ marginTop: 6 }}>
              <span className="fzl">{t('Claude works inside this line')}</span>
              <div className="fbig">
                <svg className="fi" viewBox="0 0 76 62" fill="none" aria-hidden="true">
                  <path d="M4 12a6 6 0 0 1 6-6h17l6 7h33a6 6 0 0 1 6 6v31a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="var(--chip)" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M4 22h68" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
                </svg>
                <div style={{ minWidth: 0 }}>
                  <b>{folder.name}</b>
                  <span className="pth">{folder.shown}</span>
                </div>
              </div>
              <div className="stats">
                <div className="stat">
                  <b>{folder.notes.toLocaleString(lang === 'de' ? 'de-DE' : undefined)}</b>
                  <span>{t('notes')}</span>
                </div>
                <div className="stat">
                  <b>{folder.folders.length}</b>
                  <span>{t('folders')}</span>
                </div>
                <div className="stat">
                  <b>{folder.media.toLocaleString(lang === 'de' ? 'de-DE' : undefined)}</b>
                  <span>{t('pictures and PDFs')}</span>
                </div>
              </div>
              <div className="tiles">
                {folder.folders.slice(0, 8).map((d) => (
                  <span key={d} className="tile">
                    <I d={IC.folder} />
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <div className="cap">{t('Read in place. No copy, no import, no database: when Obsidian or iA Writer changes a note, Lanes sees it at once.')}</div>
          </>
        ) : (
          <>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div className="fz" style={{ opacity: 0.6 }}>
                <span className="fzl">{t('Read in place')}</span>
                <div className="fbig">
                  <svg className="fi" viewBox="0 0 76 62" fill="none" aria-hidden="true">
                    <path d="M4 12a6 6 0 0 1 6-6h17l6 7h33a6 6 0 0 1 6 6v31a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="var(--chip)" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                  <div>
                    <b>{t('Your vault')}</b>
                    <span className="pth">{t('Pick it on the left to see it here.')}</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="cap">{t('Read in place. No copy, no import, no database: when Obsidian or iA Writer changes a note, Lanes sees it at once.')}</div>
          </>
        )
      case 'fcheck':
        return (
          <>
            <div className="shead">
              <span className="eb">{t('What changes in your vault')}</span>
            </div>
            <div className="card" style={{ padding: '6px 16px' }}>
              {plan === null ? (
                <div className="small" style={{ padding: '8px 0' }}>
                  <span className="spin" style={{ width: 12, height: 12, verticalAlign: '-2px', marginRight: 8 }} />
                  {t('Working out what to write…')}
                </div>
              ) : (
                <div className="wl">
                  {readyRows.map((w, i) => (
                    <div key={w.n + i} className={'wr' + (w.sub ? ' sub' : '')}>
                      <span className="wi">
                        <I d={w.ic} w={1.8} />
                      </span>
                      <span className={w.plain ? 'wn plain' : 'wn'}>{w.n}</span>
                      <small>{w.d}</small>
                      <span className={w.tcls}>{w.tag}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={{ marginTop: 18 }}>{askMini()}</div>
            <div className="cap">{t('This is all Lanes would add. Untick a line and it stays out.')}</div>
          </>
        )
      default:
        return null
    }
  }

  function askMini(): React.JSX.Element {
    return (
      <div className="askmini">
        <div className="am1">
          <span className="eb" style={{ color: 'var(--accent)' }}>
            {t('Claude asks')}
          </span>
        </div>
        <b>{t('Count the words in each chapter')}</b>
        <div className="amb">
          <span className="p">{t('Allow')}</span>
          <span>{t('Always allow this')}</span>
          <span>{t('No')}</span>
          <small>{t('Show command')}</small>
        </div>
      </div>
    )
  }

  const screens: Record<StepId, () => React.JSX.Element> = {
    welcome,
    idea: ideaScreen,
    claude: claudeScreen,
    folder: folderScreen,
    about: aboutScreen,
    rules: rulesScreen,
    perms: permsScreen,
    ready: readyScreen,
    fpick: fpickScreen,
    fcheck: fcheckScreen
  }

  const busy = writing >= 0 && !done

  return (
    <div className="su" data-setup="1" data-setup-step={step} data-setup-mode={mode ?? ''}>
      <div className="tb">
        <div className="tbl" />
        <div className="tbt">
          <I d={IC.lanes} w={2} />
          {t('Set up Lanes')}
        </div>
        <div className="tbr">
          <div className="seg" role="group" aria-label={t('Language')}>
            {(['en', 'de'] as const).map((l) => (
              <button key={l} type="button" className={lang === l ? 'on' : ''} onClick={() => pickLanguage(l)}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
          <button type="button" className="ibtn" aria-label={dark ? t('Light') : t('Dark')} data-setup-button="theme" onClick={() => setTheme(dark ? 'light' : 'dark')}>
            <I d={dark ? IC.sun : IC.moon} />
          </button>
        </div>
      </div>
      <div className="body">
        <div className="side">
          {step !== 'welcome' ? (
            <div className="prog">
              <div className="prow">
                <span className="eb">{`${t('Step {n} of {m}', { n: at + 1, m: order.length })} · ${t(STEP_LABEL[step])}`}</span>
              </div>
              <div className="bars">
                {order.map((id, i) => (
                  <button
                    key={id}
                    type="button"
                    className={i < at ? 'dn' : i === at ? 'nw' : ''}
                    disabled={i > at || busy}
                    aria-label={t(STEP_LABEL[id as Exclude<StepId, 'welcome'>])}
                    title={t(STEP_LABEL[id as Exclude<StepId, 'welcome'>])}
                    data-setup-rail={id}
                    onClick={() => i <= at && go(id)}
                  >
                    <i />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <div className="scroll" ref={scroller}>
            {screens[step]()}
          </div>
          {step !== 'welcome' && step !== 'ready' ? (
            <div className="foot">
              <button type="button" className="btn ghost" data-setup-button="back" onClick={back}>
                <I d={IC.back} w={1.8} />
                {t('Back')}
              </button>
              <span className="hint">
                {step === 'claude' && !claudeReady ? (
                  <button type="button" className="lnk" style={{ fontSize: 12 }} data-setup-button="later" onClick={next}>
                    {t('Continue without Claude for now')}
                  </button>
                ) : (
                  t('Nothing is written until the last step.')
                )}
              </span>
              <button type="button" className="btn pri" data-setup-button="next" disabled={!canGo} onClick={next}>
                {t('Continue')}
                <I d={IC.arrow} w={1.8} />
              </button>
            </div>
          ) : null}
          {step === 'ready' ? (
            <div className="foot">
              {writing < 0 ? (
                <button type="button" className="btn ghost" data-setup-button="back" onClick={back}>
                  <I d={IC.back} w={1.8} />
                  {t('Back')}
                </button>
              ) : null}
              <span className="hint" />
              {done ? (
                <button type="button" className="btn pri" disabled>
                  <span className="spin" style={{ borderColor: 'rgba(255,255,255,.3)', borderTopColor: 'currentColor' }} />
                  {t('Opening Lanes…')}
                </button>
              ) : (
                <button type="button" className="btn pri" data-setup-button="finish" disabled={busy || plan === null} onClick={() => void finish()}>
                  {busy ? <span className="spin" style={{ borderColor: 'rgba(255,255,255,.3)', borderTopColor: 'currentColor' }} /> : null}
                  {t('Set up')}
                </button>
              )}
            </div>
          ) : null}
        </div>
        <div className="stage">{stage()}</div>
      </div>
    </div>
  )
}
