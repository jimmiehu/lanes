import { app, BrowserWindow, Notification } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, sep } from 'node:path'
import { devEnv } from './dev'
import { handle } from './ipc'
import { lanesIn, sanitizeStatePatch } from './ipcGuard'
import { flushNow, loadState, patchState } from './state'
import { authStatus, resolveClaude } from './which'
import { addRules } from './claudeSettings'
import { isLanguage, lang, langOf, setLang, type Lang } from '../shared/i18n.ts'
import { slug } from '../shared/lanes.ts'
import { SKILLS } from '../shared/setupSkills.ts'
import { HIGHLIGHTS } from '../shared/types'
import {
  folderName,
  mergeSection,
  planSetup,
  permsFor,
  ROLES,
  RULES,
  USES,
  type PermRows,
  type RuleId,
  type About,
  type FolderLook,
  type FoundVault,
  type LayoutFolder,
  type SetupAnswers,
  type SetupInfo,
  type SetupPlan,
  permissionRules
} from '../shared/setup.ts'

/**
 * THE SETUP WINDOW: the first thing a new install shows.
 *
 * Where the three-button dialog asked only for a folder, this asks for what a
 * person needs to start: the language, whether Claude Code is there and how
 * much it may do, the folder, how it is laid out, who they are, which skills
 * to start with, and the look. It is the window's own page — the same bundle
 * the app is, mounted on its setup screen (`?setup=1`) — and it asks main
 * through the channels below, each answering that page only (ipc.ts).
 *
 * NOTHING IS WRITTEN UNTIL THE LAST SCREEN. Every answer is held in the
 * window; `lanes:setup:plan` says what they would write, and
 * `lanes:setup:finish` writes exactly that (src/shared/setup.ts decides it,
 * checks/setup-plan.mjs holds it). Quit, or closing the window, writes
 * nothing.
 *
 * Run again on the folder Lanes has — the app menu's Set Up This Folder…, or
 * Settings' Set up… — it skips the folder screen and finishes without a
 * relaunch: main reloads the window on what it wrote (index.ts setUpAgain).
 */

export interface SetupDeps {
  /** Loads the app's own page into a window, with a query of its own. */
  load: (win: BrowserWindow, search: string) => Promise<void>
  /** The system's folder picker; null for Cancel. */
  pick: (parent: BrowserWindow | null) => Promise<string | null>
  /** The sample, copied where the person says and written to the state file; null when they cancel. */
  sample: (parent: BrowserWindow | null) => Promise<string | null>
  /** The Mac's own language, of the ones Lanes speaks. */
  systemLang: () => Lang
}

/** One run of the window: what it was opened for, and how it ends. */
interface Run {
  win: BrowserWindow
  again: boolean
  /** The folder Lanes has, on a second run; on a first, the one main's picker answered, once it has. */
  folder: string | null
  /**
   * A new vault's folder, named on the Folder screen and made only when Set
   * up is pressed: its parent is there, it is not (or is empty). Main's own,
   * like `folder`; the page only ever names a place and a name.
   */
  planned: string | null
  /** The folder "Somewhere else" picked to hold a new vault, kept while the name changes. */
  elseBase?: string | null
  done: (folder: string | null) => void
  /** Main's language when the window opened — put back if it closes unanswered. */
  langBefore: Lang
}

let run: Run | null = null
let deps: SetupDeps | null = null

/** Hidden folders, and the ones no vault walk should go into. */
const SKIP = new Set(['node_modules', 'Library', '.git', '.trash', '.Trash'])

/**
 * A look at a folder: how many notes, its top-level folders, and the things
 * setup would otherwise make. Bounded, so a home folder picked by mistake is
 * counted in a moment rather than walked to the end.
 */
export async function lookAt(path: string): Promise<FolderLook> {
  const home = homedir()
  const shown = path === home ? '~' : path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path
  let notes = 0
  let media = 0
  let seen = 0
  const folders: string[] = []
  let empty = true
  const walk = async (dir: string, depth: number): Promise<void> => {
    if (seen > 40_000 || depth > 12) return
    let entries
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      seen++
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue
      if (depth === 0) {
        empty = false
        if (e.isDirectory()) folders.push(e.name)
      }
      if (e.isDirectory()) await walk(join(dir, e.name), depth + 1)
      else if (/\.md$/i.test(e.name)) notes++
      else if (/\.(png|jpe?g|gif|webp|heic|svg|pdf)$/i.test(e.name)) media++
    }
  }
  await walk(path, 0)
  let skills: string[] = []
  try {
    skills = (await readdir(join(path, '.claude', 'skills'), { withFileTypes: true }))
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort()
  } catch {
    // no skills folder
  }
  return {
    path,
    shown,
    name: basename(path) || path,
    notes,
    folders: folders.sort((a, b) => a.localeCompare(b)),
    empty,
    claudeMd: existsSync(join(path, 'CLAUDE.md')),
    ui: existsSync(join(path, 'ui')),
    aboutMe: existsSync(join(path, 'about-me.md')),
    startHere: existsSync(join(path, 'Start here.md')) || existsSync(join(path, 'Hier anfangen.md')),
    skills,
    media,
    obsidian: existsSync(join(path, '.obsidian')),
    settings: existsSync(join(path, '.claude', 'settings.json'))
  }
}

const isFolder = (p: unknown): p is string => {
  try {
    return typeof p === 'string' && isAbsolute(p) && statSync(p).isDirectory()
  } catch {
    return false
  }
}

/** A new vault's folder: its parent is a folder, and it is not there yet or holds nothing but hidden files. */
function plannable(p: string): boolean {
  if (!isAbsolute(p) || !isFolder(dirname(p))) return false
  if (!existsSync(p)) return true
  try {
    return statSync(p).isDirectory() && readdirSync(p).every((n) => n.startsWith('.'))
  } catch {
    return false
  }
}

/** The answers' permission rows as rules, by the plan's own rule (shared/setup.ts). */
function permissionRulesOf(a: SetupAnswers): ReturnType<typeof permissionRules> {
  return permissionRules(a.perms, a.safety)
}

/** Where a new vault can live, by the Folder screen's choice. Null when the place is not on this Mac. */
export function placeBase(where: string): string | null {
  const home = homedir()
  const firstDir = (cands: string[]): string | null => cands.find((c) => isFolder(c)) ?? null
  switch (where) {
    case 'mac':
      return firstDir([join(home, 'Documents'), home])
    case 'icloud':
      return firstDir([join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')])
    case 'dropbox': {
      const cloud = join(home, 'Library', 'CloudStorage')
      let inCloud: string[] = []
      try {
        inCloud = readdirSync(cloud)
          .filter((n) => /^Dropbox/i.test(n))
          .map((n) => join(cloud, n))
      } catch {
        inCloud = []
      }
      return firstDir([...inCloud, join(home, 'Dropbox')])
    }
    default:
      return null
  }
}

/** A quick, bounded look: notes in a folder and one level down, and the marks a vault leaves. */
function peek(dir: string): { notes: number; obsidian: boolean; claude: boolean } {
  let notes = 0
  let seen = 0
  const count = (d: string, depth: number): void => {
    let names: import('node:fs').Dirent[] = []
    try {
      names = readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of names) {
      if (++seen > 4000) return
      if (e.name.startsWith('.') || SKIP.has(e.name)) continue
      if (e.isDirectory() && depth < 2) count(join(d, e.name), depth + 1)
      else if (/\.md$/i.test(e.name)) notes++
    }
  }
  count(dir, 0)
  return { notes, obsidian: existsSync(join(dir, '.obsidian')), claude: existsSync(join(dir, 'CLAUDE.md')) }
}

/**
 * Vaults on this Mac: folders with Obsidian's mark, a CLAUDE.md, or a good
 * number of notes, in the places people keep them. Asked for only after the
 * screen has said macOS may ask to let Lanes look (Documents, iCloud Drive and
 * Dropbox are each behind a prompt of their own).
 */
export function findVaults(): FoundVault[] {
  const home = homedir()
  const mobile = join(home, 'Library', 'Mobile Documents')
  const cloud = join(home, 'Library', 'CloudStorage')
  const roots: { dir: string; where: FoundVault['where'] }[] = [
    { dir: join(home, 'Documents'), where: 'mac' },
    { dir: join(mobile, 'iCloud~md~obsidian', 'Documents'), where: 'icloud' },
    { dir: join(mobile, 'com~apple~CloudDocs'), where: 'icloud' },
    { dir: join(mobile, '27N4MQEA55~pro~writer', 'Documents'), where: 'icloud' },
    { dir: join(home, 'Dropbox'), where: 'dropbox' }
  ]
  try {
    for (const n of readdirSync(cloud)) roots.push({ dir: join(cloud, n), where: /^Dropbox/i.test(n) ? 'dropbox' : 'cloud' })
  } catch {
    // no cloud folders
  }
  const found: FoundVault[] = []
  const seen = new Set<string>()
  const consider = (dir: string, where: FoundVault['where']): void => {
    if (seen.has(dir)) return
    seen.add(dir)
    const p = peek(dir)
    if (!p.obsidian && !p.claude && p.notes < 12) return
    const shown = dir.startsWith(home + sep) ? `~${dir.slice(home.length)}` : dir
    found.push({ path: dir, shown, name: basename(dir), notes: p.notes, app: p.obsidian ? 'obsidian' : p.claude ? 'claude' : 'markdown', where })
  }
  for (const r of roots) {
    let kids: import('node:fs').Dirent[] = []
    try {
      kids = readdirSync(r.dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const k of kids.slice(0, 200)) {
      if (!k.isDirectory() || k.name.startsWith('.') || SKIP.has(k.name)) continue
      consider(join(r.dir, k.name), r.where)
      if (found.length >= 12) break
    }
  }
  return found.sort((x, y) => Number(y.app === 'obsidian') - Number(x.app === 'obsidian') || y.notes - x.notes).slice(0, 8)
}

/** A lane id by the lanes editor's rule: the name's slug and four random characters. */
const laneId = (name: string): string => `${slug(name) || 'lane'}-${Math.random().toString(36).slice(2, 6)}`

/** What a set of answers would write into its folder, as it stands now. */
async function planFor(a: SetupAnswers, lang: Lang): Promise<SetupPlan> {
  let claudeMd: string | null = null
  try {
    claudeMd = await readFile(join(a.folder, 'CLAUDE.md'), 'utf8')
  } catch {
    claudeMd = null
  }
  let settingsJson: string | null = null
  try {
    settingsJson = await readFile(join(a.folder, '.claude', 'settings.json'), 'utf8')
  } catch {
    settingsJson = null
  }
  const st = await loadState()
  return planSetup(a, {
    lang,
    exists: (rel) => existsSync(join(a.folder, rel)),
    claudeMd,
    settingsJson,
    lanes: lanesIn(st.lanes),
    laneId
  })
}

/** Lanes UI as it ships: beside the app when packaged, the repository's copy in development. */
function lanesUiSource(): string {
  return app.isPackaged ? join(process.resourcesPath, 'lanes-ui') : join(app.getAppPath(), 'fixtures', 'lanes-ui')
}

/**
 * The plan, written. Each file is made only where nothing is (`wx`, so even a
 * file that appeared since the plan was made is not written over); CLAUDE.md
 * is merged again from what it holds at this moment; `ui/` is copied only
 * when there is none. Then the settings and the folder, into the state file,
 * at once — what follows is a window that reads them.
 */
export async function writePlan(a: SetupAnswers, plan: SetupPlan): Promise<string[]> {
  const wrote: string[] = []
  // A new vault's own folder, named on the Folder screen: made now, not before.
  await mkdir(a.folder, { recursive: true })
  for (const item of plan.items) {
    const to = join(a.folder, item.path)
    if (item.kind === 'settings') {
      // Merged again from what the file holds now, so nothing in it is lost.
      const p = permissionRulesOf(a)
      if (item.act !== 'keep' && (await addRules(a.folder, p))) wrote.push(item.path)
      continue
    }
    if (item.kind === 'claude') {
      let now: string | null = null
      try {
        now = await readFile(to, 'utf8')
      } catch {
        now = null
      }
      const section = /<!-- lanes:setup[^>]*-->\n([\s\S]*?)\n<!-- \/lanes:setup -->/.exec(item.text ?? '')?.[1] ?? ''
      await writeFile(to, mergeSection(now, section), 'utf8')
      wrote.push(item.path)
      continue
    }
    if (item.act === 'keep') continue
    try {
      if (item.kind === 'folder') {
        await mkdir(to, { recursive: true })
      } else if (item.kind === 'ui') {
        await cp(lanesUiSource(), to, { recursive: true, errorOnExist: true, force: false })
      } else {
        await mkdir(dirname(to), { recursive: true })
        await writeFile(to, item.text ?? '', { encoding: 'utf8', flag: 'wx' })
      }
      wrote.push(item.path)
    } catch (err) {
      // There after all, or not writable: kept as it is, and said in the log.
      console.warn(`lanes: setup left ${item.path}: ${String(err).slice(0, 160)}`)
    }
  }
  const st = await loadState()
  await patchState({
    ...plan.state,
    vault: a.folder,
    lanes: [...lanesIn(st.lanes), ...plan.newLanes]
  })
  await flushNow()
  return wrote
}

/** The answers as the window sent them, held to what they may be. */
function answersIn(v: unknown, r: Run): SetupAnswers | null {
  if (typeof v !== 'object' || v === null) return null
  const a = v as Partial<Record<keyof SetupAnswers, unknown>>
  // The folder is main's: the one Lanes has, the one its own picker
  // answered (`lanes:setup:pick`), or a new one it planned from a place and
  // a name (`lanes:setup:place`) — never a path the page names.
  const mode = a.mode === 'existing' ? 'existing' : 'new'
  const folder = mode === 'new' && r.planned && plannable(r.planned) ? r.planned : r.folder
  if (!folder || (folder !== r.planned && !isFolder(folder))) return null
  const text = (x: unknown, max: number): string => (typeof x === 'string' ? x.slice(0, max) : '')
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x.slice(0, 40) : [])
  const about = (typeof a.about === 'object' && a.about !== null ? a.about : {}) as Partial<Record<keyof About, unknown>>
  // Of the folder's own top-level folders only, by name.
  const top = (f: unknown): f is string =>
    typeof f === 'string' && f !== '' && !/[/\\\0]/.test(f) && !f.startsWith('.') && isFolder(join(folder, f))
  const look = sanitizeStatePatch({ safety: a.safety })
  const safety = look.safety ?? 'standard'
  const pr = (typeof a.perms === 'object' && a.perms !== null ? a.perms : {}) as Partial<Record<keyof PermRows, unknown>>
  const base = permsFor(safety)
  const fa = (v: unknown, d: 'free' | 'ask'): 'free' | 'ask' => (v === 'free' || v === 'ask' ? v : d)
  return {
    mode,
    language: isLanguage(a.language) ? a.language : 'system',
    safety,
    perms: {
      helpers: fa(pr.helpers, base.helpers),
      web: fa(pr.web, base.web),
      programs: fa(pr.programs, base.programs),
      delete: pr.delete === 'free' || pr.delete === 'ask' || pr.delete === 'never' ? pr.delete : base.delete
    },
    rules: RULES.filter((id: RuleId) => list(a.rules).includes(id)),
    ownRules: list(a.ownRules).map((x) => text(x, 300)).filter(Boolean).slice(0, 12),
    claudeSection: mode === 'new' || a.claudeSection === true,
    folder,
    layout: list(a.layout)
      .filter((l): l is LayoutFolder => typeof l === 'object' && l !== null && ROLES.includes((l as LayoutFolder).role))
      .map((l) => ({ role: l.role, name: text(l.name, 80), on: l.on === true })),
    projects: list(a.projects).map((p) => text(p, 80)),
    lanesFrom: [...new Set(list(a.lanesFrom).filter(top))],
    about: {
      name: text(about.name, 200),
      work: text(about.work, 2000),
      uses: USES.filter((u) => list(about.uses).includes(u)),
      length: about.length === 'short' || about.length === 'thorough' ? about.length : '',
      replyIn: about.replyIn === 'en' || about.replyIn === 'de' ? about.replyIn : 'mine',
      always: text(about.always, 4000)
    },
    skills: SKILLS.map((s) => s.id).filter((id) => list(a.skills).includes(id)),
    theme: a.theme === 'light' || a.theme === 'dark' ? a.theme : 'auto',
    highlight: HIGHLIGHTS.find((h) => h.id === a.highlight)?.id ?? 'yellow',
    textScale: [0.92, 1, 1.12, 1.26].find((x) => x === a.textScale) ?? 1,
    lanesUi: a.lanesUi === true
  }
}

/** The channels, opened once for every run. Each asks the run that is open, and answers nothing without one. */
function listen(): void {
  handle('lanes:setup:info', async (): Promise<SetupInfo | null> => {
    if (!run || !deps) return null
    const st = await loadState()
    return {
      systemLang: deps.systemLang(),
      language: st.language ?? 'system',
      again: run.again,
      folder: run.folder ? await lookAt(run.folder) : null,
      start: { safety: st.safety, theme: st.theme, highlight: st.highlight, textScale: st.textScale },
      lanes: lanesIn(st.lanes)
    }
  })
  handle('lanes:setup:auth', () => authStatus())
  // The language the window picked, for what main says while it is open: the
  // folder picker's title and buttons. Written to the state file only at the end.
  handle('lanes:setup:language', (_e, id: unknown) => {
    if (!deps || !isLanguage(id)) return null
    setLang(langOf(id, deps.systemLang()))
    return true
  })
  handle('lanes:setup:pick', async (): Promise<FolderLook | null> => {
    if (!run || !deps) return null
    // A driven check cannot answer the system's picker: run under
    // LANES_SETUP, in development, the picker answers the check's own folder.
    if (run.again) return null
    const picked = devEnv('LANES_SETUP') ? devEnv('LANES_VAULT') : await deps.pick(run.win)
    if (!picked || !isFolder(picked) || !run) return null
    // Held here, and the one the plan and the write use.
    run.folder = picked
    run.planned = null
    return lookAt(picked)
  })
  // A new vault, by a place and a name: main works out the path and holds it.
  // Nothing is made until Set up. "Somewhere else" asks the system's picker
  // for the folder it goes in.
  handle('lanes:setup:place', async (_e, where: unknown, name: unknown, choose: unknown): Promise<{ path: string; shown: string } | null> => {
    if (!run || !deps || run.again) return null
    const n = folderName(typeof name === 'string' ? name : '')
    if (!n) return null
    let base: string | null = null
    if (devEnv('LANES_SETUP')) base = devEnv('LANES_VAULT') ? dirname(devEnv('LANES_VAULT') as string) : null
    else if (where === 'else') {
      if (choose === true || !run.elseBase) run.elseBase = await deps.pick(run.win)
      base = run?.elseBase ?? null
    }
    else base = typeof where === 'string' ? placeBase(where) : null
    if (!base || !run) return null
    // In a driven check the folder is the check's own, whatever the name.
    const path = devEnv('LANES_SETUP') ? (devEnv('LANES_VAULT') as string) : join(base, n)
    if (!plannable(path)) return null
    run.planned = path
    run.folder = null
    const home = homedir()
    return { path, shown: path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path }
  })
  // Vaults on this Mac, for the existing-vault screen; asked for by a click.
  let found: FoundVault[] = []
  handle('lanes:setup:vaults', (): FoundVault[] => {
    if (!run || run.again) return []
    if (devEnv('LANES_SETUP')) {
      const v = devEnv('LANES_VAULT')
      found = v && isFolder(v) ? [{ path: v, shown: v, name: basename(v), notes: peek(v).notes, app: 'markdown', where: 'mac' }] : []
    } else found = findVaults()
    return found
  })
  handle('lanes:setup:choose', async (_e, i: unknown): Promise<FolderLook | null> => {
    if (!run || run.again || typeof i !== 'number') return null
    const v = found[i]
    if (!v || !isFolder(v.path)) return null
    run.folder = v.path
    run.planned = null
    return lookAt(v.path)
  })
  // Claude Code, put in for the person: Anthropic's own installer, the one
  // step in setup that reaches the internet. Said so on the button.
  handle('lanes:setup:install', (): Promise<{ ok: boolean; said: string }> => {
    if (!run || devEnv('LANES_SETUP')) return Promise.resolve({ ok: false, said: 'not here' })
    return new Promise((done) => {
      let said = ''
      const child = spawn('/bin/bash', ['-lc', 'curl -fsSL https://claude.ai/install.sh | bash'], { stdio: ['ignore', 'pipe', 'pipe'] })
      const keep = (c: Buffer): void => {
        said = (said + c.toString('utf8')).slice(-2000)
      }
      child.stdout.on('data', keep)
      child.stderr.on('data', keep)
      const timer = setTimeout(() => child.kill(), 5 * 60_000)
      child.on('error', () => {
        clearTimeout(timer)
        done({ ok: false, said })
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        done({ ok: code === 0, said })
      })
    })
  })
  // Sign in: the CLI's own login, which opens the browser and waits. The
  // page asks `lanes:setup:auth` again when this answers.
  handle('lanes:setup:signin', (): Promise<boolean> => {
    if (!run || devEnv('LANES_SETUP')) return Promise.resolve(false)
    return new Promise((done) => {
      const c = resolveClaude()
      try {
        const child = spawn(c.bin, ['auth', 'login'], { env: { ...process.env, PATH: c.path }, stdio: 'ignore' })
        const timer = setTimeout(() => child.kill(), 10 * 60_000)
        child.on('error', () => {
          clearTimeout(timer)
          done(false)
        })
        child.on('close', (code) => {
          clearTimeout(timer)
          done(code === 0)
        })
      } catch {
        done(false)
      }
    })
  })
  // The Mac's own folder question (Documents, iCloud Drive, Dropbox each have
  // one), asked now, while setup says why: a look into the folder the vault
  // goes in, or the vault itself. True when the look got in.
  handle('lanes:setup:access', (): boolean => {
    if (!run) return false
    const dir = run.planned ? dirname(run.planned) : run.folder
    if (!dir) return false
    try {
      readdirSync(dir)
      return true
    } catch {
      return false
    }
  })
  // The Mac's own notification question, asked now, while setup says why.
  handle('lanes:setup:notify', (_e, title: unknown, body: unknown): boolean => {
    if (!run || devEnv('LANES_SETUP') || !Notification.isSupported()) return false
    new Notification({ title: String(title ?? '').slice(0, 80), body: String(body ?? '').slice(0, 200), silent: true }).show()
    return true
  })
  handle('lanes:setup:sample', async (): Promise<boolean> => {
    if (!run || !deps || run.again) return false
    const copy = await deps.sample(run.win)
    if (!copy) return false
    end(copy)
    return true
  })
  handle('lanes:setup:plan', async (_e, v: unknown): Promise<SetupPlan | null> => {
    if (!run || !deps) return null
    const a = answersIn(v, run)
    if (!a) return null
    return planFor(a, langOf(a.language, deps.systemLang()))
  })
  handle('lanes:setup:finish', async (_e, v: unknown): Promise<{ ok: boolean; wrote?: string[] }> => {
    if (!run || !deps) return { ok: false }
    const a = answersIn(v, run)
    if (!a) return { ok: false }
    const lang = langOf(a.language, deps.systemLang())
    setLang(lang)
    const plan = await planFor(a, lang)
    const wrote = await writePlan(a, plan)
    welcome = { open: plan.open, interview: a.skills.includes('get-to-know-me') }
    end(a.folder)
    return { ok: true, wrote }
  })
  handle('lanes:setup:quit', () => {
    if (run) end(null)
    return true
  })
}

/**
 * What the main window opens on after a first setup: the note to read first,
 * and whether the interview waits in the composer. Asked for once, by the
 * window (`lanes:setup:welcome`), and gone once asked.
 */
let welcome: { open: string | null; interview: boolean } | null = null
export function takeWelcome(): { open: string | null; interview: boolean } | null {
  const w = welcome
  welcome = null
  return w
}

/**
 * Ends the run: the window goes once the next one is up, so there is never a
 * moment with none. `closing` is the window already on its way out.
 */
function end(folder: string | null, closing = false): void {
  const r = run
  if (!r) return
  run = null
  if (folder === null) setLang(r.langBefore)
  r.done(folder)
  const close = (): void => {
    if (!closing && !r.win.isDestroyed()) r.win.destroy()
  }
  if (folder === null || r.again) close()
  else {
    // The main window, when it shows, takes over; a fail-safe closes this one anyway.
    app.once('browser-window-created', (_e, next) => next.once('ready-to-show', () => setTimeout(close, 150)))
    setTimeout(close, 8000)
  }
}

/**
 * Opens the setup window and resolves with the folder chosen — or null for
 * Quit, the window closed, or a second run left without finishing.
 */
export function runSetup(d: SetupDeps, opts: { again?: string } = {}): Promise<string | null> {
  if (!deps) listen()
  deps = d
  if (run) {
    run.win.show()
    run.win.focus()
    return Promise.resolve(null)
  }
  return new Promise((done) => {
    const win = new BrowserWindow({
      width: 1120,
      height: 760,
      minWidth: 940,
      minHeight: 640,
      show: false,
      backgroundColor: '#fbfaf7',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 14, y: 18 },
      fullscreenable: false,
      webPreferences: {
        preload: join(__dirname, '../preload/index.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    })
    run = { win, again: !!opts.again, folder: opts.again ?? null, planned: null, done, langBefore: lang() }
    win.once('ready-to-show', () => {
      win.show()
      // A driven check walks the screens: in development, under LANES_SETUP,
      // LANES_CAPTURE_EXEC runs here first, and again in the main window once
      // setup is done — the script knows which it is in.
      const exec = devEnv('LANES_SETUP') ? devEnv('LANES_CAPTURE_EXEC') : undefined
      if (exec) {
        setTimeout(async () => {
          try {
            const result = await win.webContents.executeJavaScript(await readFile(exec, 'utf8'))
            console.log('setup script:', typeof result === 'string' ? result : JSON.stringify(result))
          } catch (err) {
            console.error('setup script failed:', err)
          }
        }, 1200)
      }
    })
    // Closed from its own button, it is Quit on a first run and nothing on a second.
    win.on('close', () => {
      if (run?.win === win) end(null, true)
    })
    void d.load(win, 'setup=1').catch((err) => {
      console.error('lanes: setup window failed to load:', err)
      end(null)
    })
    if (devEnv('LANES_DEBUG_RENDERER')) {
      win.webContents.on('console-message', (_e, _level, message) => console.log(`[setup] ${message}`))
    }
  })
}
