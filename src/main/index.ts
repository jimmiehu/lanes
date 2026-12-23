import { app, BrowserWindow, dialog, Menu, nativeTheme, screen, session, shell, type MenuItemConstructorOptions } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CliSession, knownFlags, setPluginDirs } from './cli'
import { authStatus, resolveClaude } from './which'
import { canonicalParent, familyRoot } from '../shared/pathways'
import { openFolders } from '../shared/lanes'
import { MODELS, sessionsDir, setVault, VAULT } from './config'
import {
  createNote,
  createUntitled,
  listNotes,
  noteLinks,
  vaultGraph,
  noteMtime,
  noteOwnChange,
  notesChanged,
  openTaskCount,
  moveNote,
  readNote,
  renameNote,
  resolveLink,
  revealNote,
  trashNote,
  searchContent,
  searchTasks,
  searchComments,
  searchNotes,
  setReadOnlyFolders,
  writeNote,
  writeNoteSync,
  drainWrites,
  artifactPath,
  notePath,
  artifactsMoved,
  listArtifacts,
  saveAttachment,
  addVaultFile,
  vaultPath
} from './notes'
import {
  actOnArtifact,
  artifactActs,
  flushPageStates,
  getPageState,
  pageStateInfo,
  resetPageState,
  setPageState,
  artifactComments,
  artifactInfo,
  artifactMtime,
  artifactShown,
  changeArtifactComments,
  openArtifactActs,
  openArtifactSource,
  reattachArtifactComments,
  searchArtifactComments,
  registerArtifactScheme,
  serveArtifacts
} from './artifacts'
import { findMedia, serveMedia } from './media'
import { readPluginUrl } from '../shared/plugins'
import {
  pluginAdd,
  pluginCall,
  pluginDirsNow,
  pluginList,
  pluginLog,
  pluginRemove,
  pluginRitualRun,
  pluginRituals,
  pluginRitualSchedule,
  pluginSet,
  pluginTrust,
  ritualPrompts,
  ritualRunChanged,
  servePlugins,
  setRitualRunner,
  stopAllPlugins,
  windowsOpenAtQuit
} from './plugins'
import {
  closePluginWindow,
  focusPluginWindow,
  openPluginWindow,
  pluginWindowsOpen,
  pluginWindowsQuitting,
  pressInPluginWindow,
  probePluginWindow,
  sectionOfWindow,
  sendToPluginWindows,
  setPluginWindowDeps,
  sayFromPluginWindow,
  shootPluginWindow,
  sizePluginWindow
} from './pluginWindows'
import { fenceAllows, isArtifactPath, isArtifactUrl, vaultPathOfUrl } from '../shared/artifacts'
// The agent every artifact's page is served with, bundled from TypeScript at
// build time (see `agentScript` in electron.vite.config.ts).
import AGENT from '../renderer/src/artifact/agent.ts?agent'
import { handle, listen } from './ipc'
import { forkThread, loadThread } from './sessions'
import { checkElsewhere, transcriptStamp } from './elsewhere'
import { searchThreads, warmThreadText } from './threadText'
import { deleteSkill, listSkills, writeSkill } from './skills'
import { flushNow, loadState, patchState, readVaultSync } from './state'
import { exportNotePdf } from './pdf'
import { clearVoiceCache, keyState, listVoices, say, setKey } from './voice'
import { locate, openFound, revealFound } from './locate'
import { loadWindows } from './windows'
import { checkModel } from './models'
import { titleFor } from './title'
import { openingExchange } from '../shared/naming'
import { runShown, settleRuns, startScheduler } from './scheduler'
import { driveRefusal } from './guard'
import { DEV, devEnv } from './dev'
import { openOutside, openSpokenContent, stays } from './open'
import { foldersIn, framesOf, isSessionId, lanesIn, sanitizeStatePatch } from './ipcGuard'
import { pageShots, takePageShot } from './pageShots'
import { changeVault, ensureVault, pickFolder, takeSample } from './vaultChooser'
import { runSetup, takeWelcome, type SetupDeps } from './setup'
import { langOf, setLang, systemLangOf, t, type Lang } from '../shared/i18n.ts'
import {
  cancelRestart,
  checkForUpdates,
  currentUpdate,
  installBusy,
  installOnQuit,
  restartIntoUpdate,
  startUpdates,
  updateLanded
} from './update'
import { installingPanel, showInstalling } from './installing'
import {
  askAsPhone,
  forgetPhone,
  inboxOf,
  linkEvent,
  linkStatus,
  linkThreadsMoved,
  pairAgain,
  startLink,
  startRecordingThread,
  stopLink,
  switchLink
} from './link'
import { recheckRecordings, recordingsOverview, startRecordings } from './recordings'
import { placeGuides } from './guides'
import { doneOnMac, phoneStarted, startedOnPhone, watchFromPhone } from './fromPhone'
import { edgeGoForCheck, edgeMenuTemplate, ownKey, recordingKey, releaseEdgeKeys, setEdgeKeys, setEdgeRecording, wireEdgeKeys } from './edgeKeys'
import { edgeKeysIn } from '../shared/edge'
import {
  closeQuickPrompt,
  hideQuickPrompt,
  isQuickPanel,
  probeQuickPrompt,
  sendQuickPrompt,
  setQuickTarget,
  shootQuickPrompt,
  sizeQuickPrompt,
  takeQuickPrompt,
  toggleQuickPrompt,
  typeInQuickPrompt,
  warmQuickPrompt,
  wireQuickPrompt
} from './quickPrompt'
import { quickTargetIn } from '../shared/quick'

/*
 * dev.ts answers "is this the packaged app?" without asking electron, for a
 * reason of its own; here electron is to hand, and the two must agree. Were
 * they ever to differ, either every dev door would be open in a packaged app,
 * or a development run would ignore LANES_STATE and LANES_VAULT and boot on
 * whoever's state file and vault this Mac has. Neither is a way to run.
 */
if (DEV === app.isPackaged) {
  console.error('lanes: cannot tell whether this is the packaged app; refusing to start')
  process.exit(2)
}

/**
 * Where the state file lives. `LANES_STATE=/some/dir` moves it, which is the
 * counterpart to LANES_VAULT: a driven test run shares the installed app's
 * userData otherwise, and will happily overwrite the tabs and pins of whoever
 * has Lanes open at the time. Must run before anything reads app.getPath.
 * Development only, like every LANES_* switch but one (dev.ts).
 */
const stateDir = devEnv('LANES_STATE')
if (stateDir) app.setPath('userData', stateDir)
/*
 * And the hazard that comment names is refused rather than warned about: see
 * guard.ts. Before `whenReady`, so a refused check never gets a window. Only a
 * development run can be driven at all, so only one is asked.
 */
const refusal = DEV ? driveRefusal(process.env) : null
if (refusal) {
  console.error(refusal)
  process.exit(2)
}
/*
 * THE FOLDER, as early as it can be known: LANES_VAULT in development (every
 * driven check), else what the state file says. Read synchronously, before
 * `ready`, so nothing that asks VAULT can ask it empty-handed. Whether it is
 * there at all is the first thing `whenReady` asks (vaultChooser.ts), before
 * there is a window.
 */
setVault(devEnv('LANES_VAULT') || readVaultSync() || '')
/*
 * ONE LANES PER STATE FILE. Two over one are two schedulers over the same
 * prompts, each running every slot, and two writers of one state file, each
 * putting back what the other just changed. The lock belongs to the userData
 * directory, so it is asked for after LANES_STATE has moved that: every check
 * has its own, and a dev run beside the installed app needs one anyway. A
 * second Lanes shows the first (`second-instance`, below) and goes.
 */
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}
/*
 * The scheme an artifact's page is served under, said before `ready`: only a
 * scheme registered by then is one a page may be loaded from. See artifacts.ts.
 */
registerArtifactScheme()

/**
 * The page this app is: the dev server in development, the built `index.html`
 * otherwise. Both windows load it, and it is the only place either may go.
 */
const RENDERER_URL = devEnv('ELECTRON_RENDERER_URL')
const INDEX = join(__dirname, '../renderer/index.html')
const OWN_PAGE = RENDERER_URL ?? pathToFileURL(INDEX).href

/**
 * The one permission a page here is given: writing to the clipboard, which is
 * what every copy button does (`navigator.clipboard.writeText`). Nothing in
 * the app asks for a camera, a location, notifications or anything else, so
 * nothing else is granted — to the page or to anything that got into it.
 * And only to a window's own page: an artifact's frame is granted nothing,
 * the clipboard included. (A press on an artifact's page can still copy with
 * `document.execCommand('copy')`, which asks no permission: docs/known-gaps.md.)
 */
const GRANTED = new Set<string>(['clipboard-sanitized-write'])
const grants = (permission: string, url: string | undefined, origin: string | undefined, mainFrame: boolean | undefined): boolean =>
  GRANTED.has(permission) && mainFrame !== false && !isArtifactUrl(url) && !isArtifactUrl(origin)

/**
 * NOWHERE TO GO. Every web contents the app makes — the window, and the hidden
 * one a PDF is printed from — is held to its own page.
 *
 *  - A navigation away is stopped: a dropped file or a plain link would
 *    otherwise replace the app with whatever it pointed at, bridge and all. A
 *    window's first load is not a navigation in this sense (`loadURL` and
 *    `loadFile` never ask), which is why the print window still prints.
 *  - A new window is never made. What a `target=_blank` link asked for goes
 *    through the one door out (open.ts).
 *  - A frame inside a page — an artifact's, the one frame the window holds —
 *    may go only to another artifact in the vault, as `artifactPath` allows
 *    it. A link in it to the web or to mail goes out through the one door;
 *    anywhere else, it stays where it is.
 *  - No `<webview>`, and no permission but the one above, to a window's own
 *    page alone.
 */
app.on('web-contents-created', (_e, contents) => {
  const stay = (e: Electron.Event<{ url: string }>): void => {
    if (stays(e.url, OWN_PAGE)) return
    e.preventDefault()
    console.warn(`lanes: navigation stopped: ${e.url.slice(0, 200)}`)
  }
  contents.on('will-navigate', stay)
  contents.on('will-redirect', stay)
  /*
   * A page's link to a note of the vault — `href="plan.md"`, beside the page
   * or anywhere in it — shows the note first, in a card over the page, and the
   * page stays where it is: a dashboard is where you were, and a glance at a
   * note should not take you away from it (`NotePeek`, its Open takes it to a
   * tab). A ⌘-click, or a shift-click, which ask for a tab of their own,
   * open the note in one at once, as the same link in a note would. Only a
   * note the walk would list: nothing in a hidden or skipped folder, nothing
   * that is not there.
   */
  const noteOfPage = (url: string): string | null => {
    const rel = vaultPathOfUrl(url)
    return rel === null ? null : notePath(rel)
  }
  contents.on('will-frame-navigate', (e) => {
    if (e.isMainFrame) return
    const rel = vaultPathOfUrl(e.url)
    if (rel !== null && isArtifactPath(rel) && artifactPath(rel) !== null) return
    // A plugin's screen: only in a frame of the window's own page, and only
    // into a frame that holds nothing yet or that same section's screen — a
    // screen never takes another's frame, nor an artifact's (plugins.ts).
    const screen = readPluginUrl(e.url)
    if (screen) {
      let here = ''
      let top = false
      try {
        here = e.frame?.url ?? ''
        top = Boolean(e.frame?.parent) && !e.frame?.parent?.parent && stays(e.frame?.parent?.url ?? '', OWN_PAGE)
      } catch {
        // A frame gone by the time it is asked about goes nowhere.
      }
      const was = readPluginUrl(here.replace(/\?r=\d+$/, ''))
      if (top && (!here || here === 'about:blank' || (was?.plugin === screen.plugin && was?.section === screen.section))) return
    }
    e.preventDefault()
    const note = noteOfPage(e.url)
    if (note !== null) contents.send('lanes:peekNote', note)
    else if (/^(https?|mailto):/i.test(e.url)) void openOutside(e.url, contents)
    else console.warn(`lanes: frame navigation stopped: ${e.url.slice(0, 200)}`)
  })
  contents.on('will-attach-webview', (e) => e.preventDefault())
  contents.setWindowOpenHandler(({ url, disposition }) => {
    const note = noteOfPage(url)
    const ownTab = disposition === 'background-tab' || disposition === 'new-window'
    if (note !== null) contents.send(ownTab ? 'lanes:openNote' : 'lanes:peekNote', note)
    else void openOutside(url, contents)
    return { action: 'deny' }
  })
  contents.session.setPermissionRequestHandler((_wc, permission, grant, details) =>
    grant(grants(permission, details.requestingUrl, undefined, details.isMainFrame))
  )
  contents.session.setPermissionCheckHandler((_wc, permission, origin, details) =>
    grants(permission, details.requestingUrl, origin, details.isMainFrame)
  )
})
import {
  chatsOfNote,
  dropWeights,
  linkedNotes,
  refresh,
  relatedThreads,
  setLanes,
  threadNotes,
  threads,
  threadsCached
} from './threadIndex'
import type {
  AppState,
  Attachment,
  ForkExpect,
  ForkResult,
  Pathways,
  Quote,
  StartOptions,
  StreamEvent
} from '../shared/types'

/** One live child process per open session. */
const sessions = new Map<string, CliSession>()
let win: BrowserWindow | null = null
let scheduler: ReturnType<typeof startScheduler> | null = null
/** Whether you have come back to the Mac: the window's focus feeds it (fromPhone.ts). */
let backWatch: ReturnType<typeof watchFromPhone> | null = null
/** Set once there is a folder to work in. Until then there is no window to make. */
let launched = false
/**
 * In a driven check, where the debugger last put the pointer, in the window's
 * page: the system's own pointer never moves for a press or a wheel made
 * through the debugger, and `lanes:pointer` answers this instead.
 */
let checkPointer: { x: number; y: number } | null = null

// The second Lanes asked for this one: the window, brought forward, or made
// again if it was closed — the app outlives its window on macOS. Not while the
// first launch is still asking which folder to work in.
app.on('second-instance', () => {
  if (!app.isReady() || !launched) return
  if (!win || win.isDestroyed()) {
    createWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
})

/**
 * To the window, if there is one. Closing it does not quit the app on macOS,
 * and a scheduled run fires with no window more often than with one — so
 * "is anybody there" is asked, not assumed.
 */
function tell(channel: string, payload: unknown): boolean {
  if (!win || win.isDestroyed()) return false
  win.webContents.send(channel, payload)
  return true
}

function send(e: StreamEvent): void {
  win?.webContents.send('lanes:event', e)
  // And to the phone, when the link is on (link.ts): every thread's turn as it happens.
  linkEvent(e)
  // A finished turn has just grown its own transcript; the index wants to know,
  // and so does the sidebar, whose state line for that thread is now wrong.
  if (e.type === 'done' || e.type === 'exit') {
    scheduleRefresh(1500)
    /*
     * And again, later. The CLI names its own thread AFTER the turn it was
     * named by — the `ai-title` line is appended a few seconds behind the
     * `result` — so the sweep that fires on `done` reads a transcript that does
     * not carry the name yet. Without this second look the tab and the rail
     * both waited for the thirty-second sweep to learn what the thread is
     * called, which is a long time to sit under the opening line of your own
     * first message.
     */
    if (titleTimer) clearTimeout(titleTimer)
    titleTimer = setTimeout(() => {
      titleTimer = null
      scheduleRefresh(0)
    }, 9000)
  }
}

/**
 * Incremental upkeep. The sweep stats the session directory and re-reads only
 * the files that moved, which is cheap enough (a couple of milliseconds when
 * nothing changed) to run on a timer without anyone noticing.
 */
const SWEEP_MS = 30_000
let refreshTimer: NodeJS.Timeout | null = null
let sweepTimer: NodeJS.Timeout | null = null
/** The second look after a turn, for the name the CLI writes late. See `send`. */
let titleTimer: NodeJS.Timeout | null = null

/** Threads main is naming now, by root: two turns landing together spend one call. */
const naming = new Set<string>()

/**
 * NAMES A THREAD THE PHONE STARTED OR WROTE INTO, once a turn it asked for is
 * done (link.ts) — as the window names one open in a tab (App.tsx
 * `nameThread`), with the same Haiku call (title.ts), from the exchange that
 * opened it. The window names a thread when a turn finishes in one of its
 * tabs, and a thread started on the phone is in none: it went by the first
 * sixty characters of its opening message for good, on the phone and in the
 * rail alike.
 *
 * A thread with a name of its own is left as it is: a rename, a name either
 * namer gave it, or the CLI's own. The name is kept as a title override, the
 * store the rail, the tabs and the phone all read, and the window is told —
 * its next patch is made from what it holds, and would drop it otherwise.
 */
async function nameFromPhone(id: string): Promise<void> {
  const st = await loadState()
  const own = threadsCached(st.pathways).find((t) => t.id === id)
  const root = own?.root ?? familyRoot(st.pathways, id)
  if (st.titleOverrides?.[root] || own?.named || naming.has(root)) return
  naming.add(root)
  try {
    const opening = async (): Promise<ReturnType<typeof openingExchange>> => {
      const snap = await loadThread(id, st.pathways, st.pathwayLabels, st.contextWindows)
      return snap ? openingExchange(snap.messages) : null
    }
    // The reply is in the transcript by the turn's `result`, as a rule; one
    // look more, a moment later, for a disk that was slow to say so.
    const said = (await opening()) ?? (await new Promise((r) => setTimeout(r, 2000)).then(opening))
    if (!said) return
    const title = await titleFor(said.ask, said.reply)
    if (!title) return
    const now = await loadState()
    // Renamed, or named in a tab, while Haiku was answering: that name stands.
    if (now.titleOverrides?.[root]) return
    await patchState({ titleOverrides: { ...now.titleOverrides, [root]: title } })
    tell('lanes:named', { sessionId: root, title })
    linkThreadsMoved()
  } finally {
    naming.delete(root)
  }
}

/** Lanes' own process for a session, by pid — what elsewhere.ts leaves out. */
const ownPid = (id: string): number | undefined => sessions.get(id)?.pid

/**
 * Asks which threads another process holds (elsewhere.ts) and tells the window
 * when the answer changed. `maxAge` 0 asks afresh; the sweep's tick is happy
 * with an answer the window asked for a moment ago.
 */
async function lookElsewhere(maxAge?: number): Promise<ReturnType<typeof checkElsewhere>> {
  const res = await checkElsewhere(ownPid, maxAge)
  if (res.changed) win?.webContents.send('lanes:elsewhere', res.list)
  return res
}

function scheduleRefresh(delay: number): void {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    refreshTimer = null
    // The status bar says "synced 2m ago", and only this tick knows when we
    // last LOOKED. Deriving it in the renderer from the change pushes below
    // would report the age of the last change instead — a quiet vault would
    // read as hours out of date while being re-checked every thirty seconds.
    win?.webContents.send('lanes:swept', Date.now())
    // A phone session that came up, or went, since the last tick.
    void lookElsewhere()
    void refresh().then(async (changed) => {
      if (changed) {
        win?.webContents.send('lanes:threads', threadsCached((await loadState()).pathways))
        linkThreadsMoved()
      }
    })
    // The vault moves too, and mostly because a turn just wrote to it. Nothing
    // watches it — a CloudStorage mount delivers no events — so the same tick
    // that re-reads transcripts re-checks the notes.
    if (devEnv('LANES_DEBUG_NOTES')) console.log('[n] sweep tick')
    void notesChanged().then((changed) => {
      if (devEnv('LANES_DEBUG_NOTES')) console.log('[n] changed=', changed)
      // The artifacts came off the same walk; told only when they moved.
      if (artifactsMoved()) void listArtifacts().then((a) => win?.webContents.send('lanes:artifacts', a))
      if (!changed) return
      // The weights hold the note index they were resolved against, so a note
      // written since the last weigh is invisible to them — and a note's chat
      // count is looked up by note.
      dropWeights()
      void listNotes().then((n) => win?.webContents.send('lanes:notes', n))
    })
  }, delay)
}

/** Catches sessions run outside this app — the CLI in a terminal writes here too. */
function startSweeping(): void {
  sweepTimer = setInterval(() => scheduleRefresh(0), SWEEP_MS)
  /*
   * And the transcript text, built once in the background. Nothing on screen
   * waits for it — it exists so that the FIRST time somebody types three
   * characters into ⌘K, the answer is already there rather than seconds of
   * reading a few hundred megabytes of jsonl with the palette open and empty.
   * Deliberately after the window, and deliberately not awaited.
   */
  warmThreadText()
}

function sessionFor(
  opts: StartOptions,
  ...defaults: (Partial<Pick<StartOptions, 'safety' | 'effort'>> | undefined)[]
): CliSession {
  // A session id becomes a transcript's file name and a `--resume` argument;
  // one that is not an id is dropped, and the session gets a fresh one.
  if (opts.sessionId && !isSessionId(opts.sessionId)) opts = { ...opts, sessionId: undefined }
  // On the go is the phone link's to say (link.ts), and said on every send it
  // makes. A send from anywhere else is from the Mac, and clears it: the
  // window's options never carry it, and a process the phone left on the go
  // would otherwise stay so.
  if (!('onTheGo' in opts)) opts = { ...opts, onTheGo: undefined }
  const existing = opts.sessionId ? sessions.get(opts.sessionId) : undefined
  // A safety or effort that is none of the values is not taken: the thread
  // keeps its own, and a new one gets the defaults it was handed.
  opts = knownFlags(opts, existing?.settings, ...defaults)
  if (existing) {
    existing.configure(opts)
    return existing
  }
  const s = new CliSession(opts)
  s.on('event', send)
  sessions.set(s.sessionId, s)
  return s
}

/**
 * What a chat the page starts falls back to, for a safety or effort that is
 * none of the values: the thread's saved effort, then the app's own settings.
 */
async function defaultsFor(
  opts: StartOptions
): Promise<Partial<Pick<StartOptions, 'safety' | 'effort'>>[]> {
  const st = await loadState()
  const id = opts?.sessionId
  return [
    { effort: isSessionId(id) ? st.threadSettings?.[id]?.effort : undefined },
    { safety: st.safety, effort: st.defaultEffort }
  ]
}

/**
 * ⌘W has to be taken off the menu before the page can have it: a menu
 * accelerator is resolved before the key ever reaches the renderer, so a
 * keydown handler for it is dead code. Closing the *window* moves to ⇧⌘W.
 *
 * This replaces Electron's default menu, which means the standard roles have
 * to be re-declared rather than assumed — dropping the Edit menu here would
 * take ⌘C, ⌘V and ⌘A with it, in an app whose whole job is text.
 */
function buildMenu(): void {
  // Every item named, roles too: Electron names a role's item in English
  // whatever the app speaks, so the app menu and Edit are spelled out here
  // rather than taken whole from `appMenu` and `editMenu`.
  const name = app.name
  const template: MenuItemConstructorOptions[] = [
    {
      label: name,
      submenu: [
        { role: 'about', label: t('About {app}', { app: name }) },
        { type: 'separator' },
        // The setup window again, on the folder Lanes has (setup.ts).
        { label: t('Set Up This Folder…'), enabled: launched, click: () => void setUpAgain() },
        { type: 'separator' },
        { role: 'services', label: t('Services') },
        { type: 'separator' },
        { role: 'hide', label: t('Hide {app}', { app: name }) },
        { role: 'hideOthers', label: t('Hide Others') },
        { role: 'unhide', label: t('Show All') },
        { type: 'separator' },
        { role: 'quit', label: t('Quit {app}', { app: name }) }
      ]
    },
    {
      label: t('Edit'),
      submenu: [
        { role: 'undo', label: t('Undo') },
        { role: 'redo', label: t('Redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Cut') },
        { role: 'copy', label: t('Copy') },
        { role: 'paste', label: t('Paste') },
        { role: 'pasteAndMatchStyle', label: t('Paste and Match Style') },
        { role: 'delete', label: t('Delete') },
        { role: 'selectAll', label: t('Select All') },
        { type: 'separator' },
        {
          label: t('Speech'),
          submenu: [
            // Read aloud (renderer/src/lib/reader.ts): the note or thread in
            // front, in the Mac's own voices, with the status bar as its
            // player. Accelerators, so they work with the caret anywhere —
            // in the editor, the composer, an artifact's page.
            {
              label: t('Read Aloud'),
              accelerator: ownKey('Alt+CmdOrCtrl+R'),
              click: () => win?.webContents.send('lanes:readAloud', 'toggle')
            },
            {
              label: t('Stop Reading Aloud'),
              accelerator: ownKey('Alt+CmdOrCtrl+.'),
              click: () => win?.webContents.send('lanes:readAloud', 'stop')
            },
            { type: 'separator' },
            // The system's own: whatever is selected, in the system voice.
            { role: 'startSpeaking', label: t('Start Speaking') },
            { role: 'stopSpeaking', label: t('Stop Speaking') }
          ]
        }
      ]
    },
    {
      // The View menu as Electron makes it, but ⌘R: an artifact in front is
      // the page you mean to load again, not the whole window around it. The
      // window decides — with no page in front it loads itself again, as ⌘R
      // always did — and ⇧⌘R still loads the window whatever is in front.
      label: t('View'),
      submenu: [
        {
          label: t('Reload'),
          accelerator: ownKey('CmdOrCtrl+R'),
          // In a section's own window, that section's screen loaded again.
          click: (_item, at) => (sectionWindowOf(at)?.win ?? win)?.webContents.send('lanes:reloadPage')
        },
        { role: 'forceReload', label: t('Force Reload') },
        { role: 'toggleDevTools', label: t('Toggle Developer Tools') },
        { type: 'separator' },
        { role: 'resetZoom', label: t('Actual Size') },
        { role: 'zoomIn', label: t('Zoom In') },
        { role: 'zoomOut', label: t('Zoom Out') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('Toggle Full Screen') }
      ]
    },
    // The edge menu's shortcuts, each with its key (edgeKeys.ts).
    edgeMenuTemplate(),
    {
      label: t('Window'),
      submenu: [
        {
          label: t('Close Tab'),
          accelerator: ownKey('CmdOrCtrl+W'),
          // A section's own window has no tabs: ⌘W there closes it.
          click: (_item, at) => {
            const own = sectionWindowOf(at)
            if (own) closePluginWindow(own.plugin, own.section)
            else win?.webContents.send('lanes:closeTab')
          }
        },
        { role: 'close', label: t('Close Window'), accelerator: ownKey('Shift+CmdOrCtrl+W') },
        { role: 'minimize', label: t('Minimize') },
        { type: 'separator' },
        { role: 'front', label: t('Bring All to Front') }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/** The section a menu's window is, when the menu was used in a section's own window. */
const sectionWindowOf = (at: unknown): ReturnType<typeof sectionOfWindow> =>
  at instanceof BrowserWindow ? sectionOfWindow(at.webContents) : null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    // 900 was sized for two rails totalling 622px. There is one 250px rail now,
    // and the shedding table sheds all the way down to a 300px pane — so the
    // app is meant to work far narrower than it was allowed to be.
    minWidth: 560,
    minHeight: 620,
    show: false,
    backgroundColor: '#f0f0f0',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 18 },
    webPreferences: {
      // Sandboxed, so the page's own process can reach nothing but the bridge
      // the preload hands it. The preload is built as CommonJS for it (see
      // electron.vite.config.ts).
      preload: join(__dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      /*
       * Electron throttles a window that is not on screen — timers, rAF and the
       * compositor's own animations, smooth scrolling included. This window is
       * doing real work while you are in another app: a CLI answer streaming in
       * is the whole point of the thing, and it is exactly then that nobody is
       * looking at it. The checks in checks/ meet the same wall from the other
       * side, going green or red on whether the app happened to be frontmost.
       */
      backgroundThrottling: false
    }
  })

  // A renderer that dies at mount leaves a blank window and says nothing to the
  // terminal — and the capture harness runs headless, so there are no devtools
  // to open. LANES_DEBUG_RENDERER pipes the page's console through to stdout,
  // which is the only way to see a mount-time throw from a scripted run.
  if (devEnv('LANES_DEBUG_RENDERER')) {
    win.webContents.on('console-message', (_e, _level, message, line, source) => {
      console.log(`[renderer] ${message}${source ? ` (${source}:${line})` : ''}`)
    })
  }

  // LANES_DEBUG_FRAMES: each frame inside the window as it loads, with the
  // process it runs in beside the window's own — how checks/frame-process.mjs
  // knows an artifact's page runs apart from the app's.
  if (devEnv('LANES_DEBUG_FRAMES')) {
    win.webContents.on('did-frame-finish-load', (_e, isMainFrame) => {
      if (isMainFrame || !win || win.isDestroyed()) return
      const main = win.webContents.mainFrame
      for (const f of main.framesInSubtree) {
        if (f === main) continue
        console.log(`[frames] ${f.url.slice(0, 160)} os=${f.osProcessId} window=${main.osProcessId}`)
      }
    })
  }

  // A key being recorded for an edge shortcut goes to the recorder, never to
  // the menu or the page: ⌘W pressed to be recorded must not close the tab.
  win.webContents.on('before-input-event', (e, input) => {
    if (win && recordingKey(win, input)) e.preventDefault()
  })

  win.on('ready-to-show', () => {
    win?.show()
    // Dev affordance: LANES_CAPTURE=<path> renders once, writes a PNG and quits.
    // Used for the side-by-side fidelity pass against the prototype.
    const shot = devEnv('LANES_CAPTURE')
    if (shot) {
      setTimeout(async () => {
        /*
         * FOCUSED BEFORE THE SCRIPT RUNS, not just before the shot.
         *
         * A driven check is standing in for a person, and a person's window has
         * focus. Anything the app decides from `document.hasFocus()` — whether
         * an answer counts as seen, most obviously — was being asked in a state
         * no reader is ever in, and answered the same way every time.
         */
        /*
         * HELD FOCUSED FOR THE WHOLE RUN.
         *
         * A driven check stands in for a person, and a person's app is the
         * front one. `win.focus()` alone is not enough on macOS — the window
         * comes forward inside an application that is still in the background,
         * and the page's `document.hasFocus()` stays false — and a single
         * `app.focus()` does not hold: the shell that launched this takes it
         * back a second or two later, in the middle of the script. So it is
         * re-asserted until the shot, which is the only way anything the app
         * decides from focus can be checked at all.
         */
        win?.show()
        /*
         * AND FOCUSED AS THE PAGE SEES IT, whoever owns the screen. Re-asserting
         * the app's focus works only while macOS lets an app come forward: with
         * the screen locked — an unattended run — `document.hasFocus()` stays
         * false and no focus event fires, and every check of something the app
         * decides from focus fails for a reason that is not the app's. The
         * page's own focus emulation makes it the focused page by itself. Only
         * here, in a driven capture, which only a development run can make.
         */
        try {
          win?.webContents.debugger.attach('1.3')
          await win?.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
        } catch (err) {
          console.warn('lanes: focus emulation unavailable:', err)
        }
        /*
         * AND A REAL PRESS, for a check that needs one. Some things answer only
         * to a press a person makes — an artifact's page hands over a draft
         * only just after one — and a script's events are never that. So a
         * check in the window's own page logs `lanes-check:press <x> <y>`, and
         * it is pressed there, through the debugger, as the system would press
         * it — or `lanes-check:key <letter>`, a letter typed wherever the focus
         * is (`alt+3`, ⌥3; `alt+6`, ⌥6; `alt+0`, ⌥0; `meta+k`, ⌘K; `meta+shift+t`, ⇧⌘T; `meta+alt+1`, ⌥⌘1; `ctrl+tab`, ⌃⇥; `menu+w`, the menu's
         * ⌘W; `menu+read` and `menu+stop`, its ⌥⌘R and ⌥⌘.), or `lanes-check:wheel <x> <y>`, the wheel turned there — or
         * `lanes-check:wheel <x> <y> <dx> <dy> <ms>`, a trackpad's, made at that time. Only from
         * the window's own page, and only here.
         */
        win?.webContents.on('console-message', (details) => {
          if (details.frame?.parent || !win) return
          const dbg = win.webContents.debugger
          const m = /^lanes-check:(press|wheel|move) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)(?: (-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (\d+(?:\.\d+)?))?$/.exec(details.message)
          const k = /^lanes-check:key ([a-z]|alt\+[0-6]|meta\+[a-z1-9]|meta\+shift\+[a-z]|meta\+alt\+[1-9]|ctrl\+tab|menu\+(?:[wr]|read|stop))$/.exec(details.message)
          /*
           * AND THE PHONE, AND A RETURN TO THE MAC. `lanes-check:phone-start
           * <words>` starts a thread as the iPhone does, through the link's own
           * door (link.ts `askAsPhone`, no network); `lanes-check:back` says you
           * came back to the Mac, as an unlock or a wake says it (fromPhone.ts).
           */
          const ph = /^lanes-check:(phone-start|back)(?: (.{1,400}))?$/.exec(details.message)
          if (ph?.[1] === 'phone-start') {
            void askAsPhone('start', { text: ph[2] ?? 'From the phone', id: `check-${Date.now()}`, onTheGo: false })
            return
          }
          if (ph?.[1] === 'back') {
            win.webContents.send('lanes:back', 'unlock')
            return
          }
          /*
           * AND A RECORDING FROM THE PHONE (recordings.ts). `lanes-check:phone-recording
           * meeting|voice <title>` sends one as the phone does, through the link's
           * own door: its one piece where the pieces go, then the ask. The sound is
           * what checks/stand-ins/whisper-cli.mjs reads: two sentences, a pause apart.
           */
          const pr = /^lanes-check:phone-recording (meeting|voice)(?: (.{1,120}))?$/.exec(details.message)
          if (pr) {
            const id = randomUUID()
            const bytes = Buffer.from('RIFF....WAVE' + JSON.stringify({ t: [[0, 2000, 'Hallo aus dem Raum.'], [4600, 7000, 'Zweiter Punkt: der Garten.']] }))
            const dir = join(app.getPath('userData'), 'phone-meetings', id)
            void mkdir(dir, { recursive: true })
              .then(() => writeFile(join(dir, '0.part'), bytes))
              .then(() =>
                askAsPhone('recording', {
                  id,
                  kind: pr[1],
                  title: pr[2] ?? '',
                  at: Date.now(),
                  seconds: 7,
                  count: 1,
                  sha: createHash('sha256').update(bytes).digest('hex'),
                  type: 'audio/mp4',
                  marks: [{ at: 3, kind: 'mark' }]
                })
              )
            return
          }
          /*
           * AND THE SHORTCUTS MENU. `lanes-check:edge <id>` runs that item of
           * the menu as its accelerator would: a key sent through the
           * debugger reaches the page, never the menu.
           */
          const em = /^lanes-check:edge (\S{1,600})$/.exec(details.message)
          // And a picture of the window as it is now, beside the check's own (shot-<name>.png).
          const sh = /^lanes-check:shot ([a-z0-9-]{1,40})$/.exec(details.message)
          if (sh) {
            void win.webContents.capturePage().then((img) => writeFile(shot.replace(/\.png$/, '') + `-${sh[1]}.png`, img.toPNG()))
            return
          }
          if (em) {
            edgeGoForCheck(em[1])
            return
          }
          if (!m && !k) return
          if (m) checkPointer = { x: Number(m[2]), y: Number(m[3]) }
          void (async () => {
            const chord = /^(alt|meta|meta\+shift|meta\+alt)\+([a-z0-9])$/.exec(k?.[1] ?? '')
            if (k?.[1] === 'menu+w' || k?.[1] === 'menu+r') {
              // The menu's own item, as its accelerator runs it: a key sent
              // through the debugger reaches the page, never the menu.
              win.webContents.send(k[1] === 'menu+w' ? 'lanes:closeTab' : 'lanes:reloadPage')
            } else if (k?.[1] === 'menu+read' || k?.[1] === 'menu+stop') {
              // Edit → Speech: ⌥⌘R and ⌥⌘., menu accelerators as well.
              win.webContents.send('lanes:readAloud', k[1] === 'menu+read' ? 'toggle' : 'stop')
            } else if (chord || k?.[1] === 'ctrl+tab') {
              // ⌥ and a digit, ⌘ and a letter or a digit, ⌃⇥ — typed wherever
              // the caret is, as the system types them.
              const [mod, ch] = chord ? [chord[1], chord[2]] : ['ctrl', 'tab']
              const digit = /^[0-9]$/.test(ch)
              const key = {
                key: ch === 'tab' ? 'Tab' : mod === 'meta+shift' ? ch.toUpperCase() : ch,
                code: ch === 'tab' ? 'Tab' : digit ? `Digit${ch}` : `Key${ch.toUpperCase()}`,
                windowsVirtualKeyCode: ch === 'tab' ? 9 : ch.toUpperCase().charCodeAt(0),
                modifiers: mod === 'alt' ? 1 : mod === 'ctrl' ? 2 : mod === 'meta+shift' ? 4 | 8 : mod === 'meta+alt' ? 4 | 1 : 4
              }
              await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key })
              await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
            } else if (k) {
              const key = { key: k[1], code: `Key${k[1].toUpperCase()}`, windowsVirtualKeyCode: k[1].toUpperCase().charCodeAt(0) }
              await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', text: k[1], ...key })
              await dbg.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...key })
            } else if (m?.[1] === 'wheel' && m[4] !== undefined) {
              // A trackpad's wheel, sideways or not, made at a time of the
              // check's (ms since the epoch), with the pointer there first.
              const at = { x: Number(m[2]), y: Number(m[3]), timestamp: Number(m[6]) / 1000 }
              await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at })
              await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: Number(m[4]), deltaY: Number(m[5]) })
            } else if (m?.[1] === 'move') {
              // The pointer moved there, nothing pressed: the edge of the window touched.
              await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Number(m[2]), y: Number(m[3]) })
            } else if (m?.[1] === 'wheel') {
              await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseWheel', x: Number(m[2]), y: Number(m[3]), deltaX: 0, deltaY: 40 })
            } else if (m) {
              const at = { x: Number(m[2]), y: Number(m[3]), button: 'left', clickCount: 1 }
              for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await dbg.sendCommand('Input.dispatchMouseEvent', { type, ...at })
            }
          })().catch((err) => console.warn('lanes: press unavailable:', err))
        })
        const hold = setInterval(() => {
          app.focus({ steal: true })
          win?.focus()
        }, 700)
        app.focus({ steal: true })
        win?.focus()
        await new Promise((r) => setTimeout(r, 400))
        // LANES_CAPTURE_EXEC runs a script in the page first, so a capture can
        // show the app after an interaction rather than only at rest.
        const exec = devEnv('LANES_CAPTURE_EXEC')
        if (exec) {
          try {
            const result = await win?.webContents.executeJavaScript(await readFile(exec, 'utf8'))
            // As JSON when it is not a string already, so checks/run.mjs reads
            // the whole result rather than util.inspect's abbreviation of it.
            if (result !== undefined) {
              console.log('capture script:', typeof result === 'string' ? result : JSON.stringify(result))
            }
          } catch (err) {
            console.error('capture script failed:', err)
          }
        }
        clearInterval(hold)
        // An unfocused window stops compositing, and capturePage then returns a
        // stale frame — so bring it forward and let it paint before shooting.
        win?.show()
        win?.focus()
        await new Promise((r) => setTimeout(r, 700))
        const img = await win?.webContents.capturePage()
        if (img) await writeFile(shot, img.toPNG())
        app.quit()
      }, Number(devEnv('LANES_CAPTURE_DELAY') ?? 3500))
    }
  })

  // Another app had the window and it is back in front: you are back, and the
  // window offers what the phone started meanwhile (fromPhone.ts).
  win.on('blur', () => backWatch?.blurred())
  win.on('focus', () => backWatch?.focused())

  // Closed is gone. Every `win?.` after this is a no-op rather than a call into
  // a destroyed window — which is what a scheduled run, or a turn left running
  // when the window closed, would otherwise make on every event.
  win.on('closed', () => {
    win = null
    // Off the Mac the app quits with its window; the quick prompt's hidden panel must not hold it open.
    if (process.platform !== 'darwin') closeQuickPrompt()
  })

  // Where its links go, and where it may itself go, is decided for every
  // window at once: see `web-contents-created`, above.
  if (RENDERER_URL) {
    void win.loadURL(RENDERER_URL)
  } else {
    void win.loadFile(INDEX)
  }
}

/**
 * Kinship records outlive nothing. A pathway whose own transcript has gone is a
 * record pointing at a missing file, and one whose PARENT has gone has nothing
 * left to be a path *of* — both are dropped, which promotes whatever survives
 * to a thread of its own. That is safe precisely because a pathway is a whole
 * transcript: a promoted one loses its grouping and not a word of itself.
 *
 * Runs at bootstrap, so the renderer is never handed a family with a hole in it.
 */
async function prunedState(): Promise<AppState> {
  const state = await loadState()
  const ids = Object.keys(state.pathways)
  if (!ids.length) return state
  let live: Set<string>
  try {
    live = new Set(
      (await readdir(sessionsDir())).filter((f) => f.endsWith('.jsonl')).map((f) => basename(f, '.jsonl'))
    )
  } catch {
    // A session directory we cannot read is not evidence that anything is gone.
    return state
  }
  const pathways: Pathways = {}
  for (const [child, rec] of Object.entries(state.pathways)) {
    if (live.has(child) && live.has(rec.parent)) pathways[child] = rec
  }
  const pathwayLabels: Record<string, string> = {}
  for (const [at, label] of Object.entries(state.pathwayLabels)) {
    if (live.has(at)) pathwayLabels[at] = label
  }
  const pathwayActive: Record<string, string> = {}
  for (const [root, at] of Object.entries(state.pathwayActive)) {
    // Checked against the map this pass just rewrote, not merely against the
    // disk. Dropping a record in the middle of a family — the parent gone, both
    // ends still there — re-roots what is left, and a pointer that survived on
    // its own file's liveness would then aim a thread at a path no longer in it.
    if (live.has(at) && familyRoot(pathways, at) === root) pathwayActive[root] = at
  }
  if (
    Object.keys(pathways).length === ids.length &&
    Object.keys(pathwayActive).length === Object.keys(state.pathwayActive).length &&
    Object.keys(pathwayLabels).length === Object.keys(state.pathwayLabels).length
  ) {
    return state
  }
  return patchState({ pathways, pathwayActive, pathwayLabels })
}

/** The language the Mac asks for, out of the ones Lanes speaks (src/shared/i18n.ts). */
const systemLang = (): Lang => systemLangOf(app.getPreferredSystemLanguages())

/** Dark, as the app is: the ground a section's window opens on before its page paints. */
let lookDark = false
const darkOf = (theme: string): boolean => theme === 'dark' || (theme === 'auto' && nativeTheme.shouldUseDarkColors)

/** What a section's own window wears of the app: its theme, its text size, its highlight, its language. */
function lookOf(st: AppState): { theme: AppState['theme']; textScale: number; measure: number; highlight: AppState['highlight']; lang: Lang; skin: AppState['skin'] } {
  lookDark = darkOf(st.theme)
  return { theme: st.theme, textScale: st.textScale, measure: st.measure, highlight: st.highlight, lang: langOf(st.language, systemLang()), skin: st.skin === 'paper' ? 'paper' : 'classic' }
}

/** What the setup window needs of main: the app's own page, the system's pickers, the sample. */
const setupDeps: SetupDeps = {
  load: (w, search) => (RENDERER_URL ? w.loadURL(`${RENDERER_URL}?${search}`) : w.loadFile(INDEX, { search })),
  pick: (parent) =>
    pickFolder(parent, {
      title: t('Choose the folder Lanes works in'),
      buttonLabel: t('Use This Folder')
    }),
  sample: (parent) => takeSample(parent),
  systemLang
}

/**
 * Setup again, on the folder Lanes has: from the app menu or Settings. Nothing
 * stops until it is finished; then whatever runs is stopped, every note's last
 * words written, what main holds of the setup read again, and the window
 * reloaded on it — the new lanes, look and language, and the note to read
 * first. `asked`: the window has already asked whether a running turn may stop.
 */
async function setUpAgain(asked = false): Promise<{ ok: boolean; reason?: string }> {
  if (!VAULT) return { ok: false, reason: 'no folder' }
  if (!asked && sessions.size > 0) {
    const parent = win && !win.isDestroyed() ? win : undefined
    const opts = {
      type: 'question' as const,
      buttons: [t('Set Up and Stop It'), t('Keep Working')],
      defaultId: 1,
      cancelId: 1,
      message: t('A turn is running.'),
      detail: t('Finishing setup reloads the window, which stops it where it is.')
    }
    const { response } = parent ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts)
    if (response !== 0) return { ok: false, reason: 'cancelled' }
  }
  const done = await runSetup(setupDeps, { again: VAULT })
  if (!done) return { ok: false, reason: 'cancelled' }
  for (const s of sessions.values()) s.kill()
  sessions.clear()
  await drainWrites()
  // The notes just written, in the index before the window asks for the first of them.
  await notesChanged()
  const st = await loadState()
  setLanes(st.lanes)
  setReadOnlyFolders(foldersIn(st.readOnlyFolders), openFolders(st))
  setLang(langOf(st.language, systemLang()))
  buildMenu()
  // The window closed meanwhile (the app outlives it on macOS): made again.
  if (!win || win.isDestroyed()) createWindow()
  else {
    win.webContents.reload()
    win.show()
    win.focus()
  }
  return { ok: true }
}

app.whenReady().then(async () => {
  // The language the menu and every dialog speak, before the first of them:
  // the one picked in Settings, or the Mac's.
  setLang(langOf((await loadState()).language, systemLang()))
  // A folder to work in, before anything else: no folder at all, and the
  // setup window asks for it and for the rest of a first run (setup.ts); one
  // that is gone, and the person is asked for it again. Quit there is Quit.
  if (!(await ensureVault(() => runSetup(setupDeps)))) return
  launched = true
  // What main holds of the person's setup, for the questions asked too often
  // to wait on the state file: which lane a thread is in, and which notes are
  // read only. Kept up to date by the patchState handler below.
  {
    const st = await loadState()
    setLanes(st.lanes)
    setReadOnlyFolders(foldersIn(st.readOnlyFolders), openFolders(st))
  }
  // Before any turn can report its context: the windows the CLI has said.
  await loadWindows()
  // The rules a thread reads before it writes a phone version of a page, the
  // ones this Lanes ships, into the folder's .lanes/ (guides.ts). Not waited
  // on: a launch never waits on a write to the folder, and it takes a moment.
  void placeGuides()
  /*
   * ARTIFACTS, and the fence around the session. An artifact's page is served
   * from the vault by artifacts.ts, under a policy the switch in Settings →
   * Safety decides, read at each request. And every request any page makes
   * for the web is put to `fenceAllows` before it goes: the dev server for the
   * app's own page in development, an artifact's own `https:` with the switch
   * on, and nothing else — so "Lanes makes no network calls" holds in the
   * session, not only in the policies.
   */
  const web = async (): Promise<boolean> => (await loadState()).flags.artifactsWeb === true
  serveArtifacts({ agent: AGENT, web })
  // A note's pictures, sounds and films, from the vault (media.ts).
  serveMedia()
  // A plugin's screens, from its engine (plugins.ts); what its engine says goes to the window,
  // and to every section shown in a window of its own (pluginWindows.ts).
  servePlugins((channel, payload) => {
    win?.webContents.send(channel, payload)
    sendToPluginWindows(channel, payload)
  })
  setPluginWindowDeps({
    load: setupDeps.load,
    main: () => (win && !win.isDestroyed() ? win : null),
    dark: () => lookDark
  })
  setPluginDirs(pluginDirsNow)
  const devOrigin = RENDERER_URL ? new URL(RENDERER_URL).origin : null
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (details, callback) => {
      let frame = ''
      try {
        frame = details.frame?.url ?? ''
      } catch {
        // A frame gone by the time it is asked about is no artifact's.
      }
      void web().then((on) => {
        const ok = fenceAllows(details.url, frame, on, devOrigin)
        if (!ok) console.warn(`lanes: request fenced: ${details.url.slice(0, 200)}`)
        callback({ cancel: !ok })
      })
    }
  )
  handle('lanes:bootstrap', async () => {
    const state = await prunedState()
    return { vault: VAULT, models: MODELS, lanes: lanesIn(state.lanes), state, systemLang: systemLang() }
  })

  // An update follow.sh has ready, and restarting into it: see update.ts.
  handle('lanes:update', () => currentUpdate())
  handle('lanes:updateRestart', () => restartIntoUpdate())
  handle('lanes:updateCancel', () => cancelRestart())
  handle('lanes:updateCheck', () => checkForUpdates())
  // What the last quit with an update did: said once, in the status bar, at this launch.
  handle('lanes:updateLanded', () => updateLanded())

  handle('lanes:note', (_e, path: string) => readNote(path))
  handle('lanes:noteWrite', (_e, path: string, body: string, base?: number) => writeNote(path, body, base))
  // The window closing: whatever the renderer still owes a note is written
  // before the reply, because after the reply there is no renderer to wait on.
  listen('lanes:noteWriteSync', (e, path: string, body: string, base?: number, pending?: boolean) => {
    e.returnValue = writeNoteSync(path, body, base, pending)
  })
  handle('lanes:noteCreate', async (_e, name: string, into: string) => {
    const res = await createNote(name, into)
    // createNote grafts the new note into the live index so it opens straight
    // away, and that is exactly what stops the sweep noticing: the graft
    // re-signs the index with the new note in it, so the signature the sweep
    // compares matches and it never fires. The weight layer counted chats per
    // note before this one existed, and a note missing from that count reports
    // no chats at all — on the note the reader is looking straight at.
    if (res.ok) dropWeights()
    return res
  })
  // The nameless one ⌘N makes. Grafted the same way, so dropped the same way.
  handle('lanes:noteCreateUntitled', async (_e, into: string) => {
    const res = await createUntitled(into)
    if (res.ok) dropWeights()
    return res
  })
  handle('lanes:noteMtime', (_e, path: string) => noteMtime(path))
  handle('lanes:noteOwnChange', (_e, path: string) => noteOwnChange(path))
  handle('lanes:reveal', (_e, path: string) => revealNote(path))
  // A path as written — in backticks in a note, in a thread — found, then
  // opened or shown. See locate.ts.
  handle('lanes:locate', (_e, text: string, note: string, link?: boolean) => locate(text, note, link === true))
  handle('lanes:openFound', (_e, path: string) => openFound(path))
  // Settings → Read aloud: the Mac's voices are downloaded there. No argument.
  handle('lanes:openSpokenContent', () => openSpokenContent())
  handle('lanes:revealFound', (_e, path: string) => revealFound(path))
  /*
   * The three that move a note around on disk. Each brings the note index up
   * to date itself — a rename or a move patches it in place, a trash drops it —
   * and each hands back the new path so the renderer can follow the note rather
   * than lose the tab that was showing it. The weights are dropped here for the
   * reason noteCreate gives: they count chats per note path, and each of these
   * changes which paths are notes.
   */
  handle('lanes:noteRename', async (_e, path: string, name: string, free?: boolean) => {
    const res = await renameNote(path, name, { freeName: Boolean(free) })
    if (res.ok) dropWeights()
    return res
  })
  handle('lanes:noteMove', async (_e, path: string, folder: string) => {
    const res = await moveNote(path, folder)
    if (res.ok) dropWeights()
    return res
  })
  handle('lanes:noteTrash', async (_e, path: string) => {
    const res = await trashNote(path)
    if (res.ok) dropWeights()
    return res
  })
  handle('lanes:resolveLink', (_e, target: string) => resolveLink(target))
  // A picture, a sound, a film or a document a note embeds (`![[photo.jpg]]`):
  // where it is, and the `lanes-media:` address it is drawn from. See media.ts.
  handle('lanes:mediaFind', (_e, target: unknown, from: unknown) => findMedia(target, from))
  handle('lanes:title', (_e, ask: string, reply: string) => titleFor(ask, reply))
  handle('lanes:modelCheck', (_e, cliId: string) => checkModel(cliId))
  handle('lanes:notePdf', (_e, path: string) => exportNotePdf(path))
  // Read aloud in an ElevenLabs voice: off unless switched on, with a key (voice.ts).
  handle('lanes:voiceKey', (_e, key: unknown) => setKey(key))
  handle('lanes:voiceKeyState', () => keyState())
  handle('lanes:voiceList', () => listVoices())
  handle('lanes:voiceSay', (_e, req: unknown) => say(req))
  handle('lanes:voiceForget', () => clearVoiceCache())
  handle('lanes:searchNotes', (_e, query: string) => searchNotes(query))
  handle('lanes:linked', (_e, threadId: string) => linkedNotes(threadId))
  handle('lanes:related', async (_e, threadId: string) =>
    relatedThreads(threadId, (await loadState()).pathways)
  )
  handle('lanes:noteLinks', (_e, path: string) => noteLinks(path))
  // The vault as a graph — its notes, their links, and each thread's notes,
  // for the graph tab. Read off the index; nothing opened, nothing written.
  handle('lanes:graph', async () => vaultGraph(await threadNotes((await loadState()).pathways)))
  // Attachments live in the state file rather than the index, so they are read
  // here rather than passed across from the renderer — one source, and a
  // renderer that has not loaded yet cannot hand over a half-built map.
  // `wrote`: of the threads that touched a path that is no note — an
  // artifact — only those that wrote or edited it.
  handle('lanes:chatsOfNote', async (_e, path: string, wrote?: boolean) => {
    const { attachments, pathways } = await loadState()
    const attached = Object.entries(attachments)
      .filter(([, note]) => note === path)
      .map(([id]) => id)
    return chatsOfNote(path, attached, pathways, wrote === true)
  })
  handle('lanes:skills', () => listSkills())
  handle('lanes:writeSkill', (_e, id: string, name: string, description: string) =>
    writeSkill(id, name, description)
  )
  handle('lanes:deleteSkill', (_e, id: string) => deleteSkill(id))

  handle('lanes:state', () => loadState())
  handle('lanes:patchState', async (_e, patch: Partial<AppState>) => {
    // Checked at the door: a key of the wrong type is dropped, the rest lands.
    const clean = sanitizeStatePatch(patch)
    const next = await patchState(clean)
    // A thread the phone started, opened here: no longer offered (fromPhone.ts).
    if (Array.isArray(clean.visited)) void doneOnMac(clean.visited.filter(isSessionId))
    // A prompt saved may be a schedule set, and the switch may have just been
    // turned on: asked now, not in thirty seconds.
    if ('prompts' in clean || 'flags' in clean) scheduler?.poke()
    // Lanes changed in Settings re-file every thread — the lane is worked out
    // from what a thread touched each time the list is made, so the list is
    // made again now rather than at the next sweep.
    if ('lanes' in clean) {
      setLanes(next.lanes)
      // Said to the window whoever patched them, then the threads re-filed.
      tell('lanes:lanes', lanesIn(next.lanes))
      tell('lanes:threads', threadsCached(next.pathways))
    }
    if ('readOnlyFolders' in clean || 'phoneLink' in clean) setReadOnlyFolders(foldersIn(next.readOnlyFolders), openFolders(next))
    // Another language: the menu is built again in it, and every dialog after.
    if ('language' in clean) {
      setLang(langOf(next.language, systemLang()))
      buildMenu()
    }
    // The look a section's own window wears follows the app's, as it changes.
    if ('theme' in clean || 'textScale' in clean || 'highlight' in clean || 'language' in clean || 'measure' in clean || 'skin' in clean) {
      sendToPluginWindows('lanes:look', lookOf(next))
    }
    return next
  })
  // Another folder to work in, from Settings: picked, written, relaunched on.
  // Whatever is running is stopped and every note's last words written first —
  // the window has already asked whether a running turn may be stopped.
  handle('lanes:chooseVault', () =>
    changeVault(win && !win.isDestroyed() ? win : null, async () => {
      for (const s of sessions.values()) s.kill()
      sessions.clear()
      await drainWrites()
    })
  )
  // The window made a scheduled run's tab, so the next one to open need not.
  handle('lanes:runShown', (_e, promptId: string) => runShown(promptId))
  handle('lanes:notesList', () => listNotes())
  // Artifacts: what a tab opens on, the poll's one number, ⌘K's list, and the
  // page's source as text. Each path through `artifactPath` (artifacts.ts).
  handle('lanes:artifactInfo', (_e, path: string) => artifactInfo(path))
  // PLUGINS (plugins.ts): the list, and what Settings → Plugins does to one —
  // adding is main's own folder dialog, trusting and removing ask in main's
  // own dialog. A screen's calls to its engine come through the window, held
  // there to the frame that is the screen, and here to what MCP Apps allows.
  handle('lanes:pluginList', () => pluginList())
  handle('lanes:pluginAdd', () => pluginAdd(win))
  handle('lanes:pluginSet', (_e, id: unknown, patch: unknown) =>
    typeof id === 'string' && typeof patch === 'object' && patch !== null ? pluginSet(id, patch as { enabled?: unknown; threads?: unknown }) : false
  )
  handle('lanes:pluginTrust', (_e, id: unknown) => (typeof id === 'string' ? pluginTrust(id, win) : false))
  handle('lanes:pluginRemove', (_e, id: unknown) => (typeof id === 'string' ? pluginRemove(id, win) : false))
  handle('lanes:pluginLog', (_e, id: unknown) => (typeof id === 'string' ? pluginLog(id) : false))
  // A plugin's rituals (plugins.ts): how they stand, one run now, a schedule
  // switched. The window asks only for the screen in front, after a press there.
  handle('lanes:pluginRituals', (_e, id: unknown) => (typeof id === 'string' ? pluginRituals(id) : []))
  // A section in a window of its own (pluginWindows.ts): opened from the app's window, brought forward, listed.
  const twoNames = (a: unknown, b: unknown): a is string => typeof a === 'string' && typeof b === 'string'
  handle('lanes:pluginDetach', (_e, plugin: unknown, section: unknown) =>
    twoNames(plugin, section) ? openPluginWindow(plugin, section as string) : false
  )
  handle('lanes:pluginWindowFocus', (_e, plugin: unknown, section: unknown) =>
    twoNames(plugin, section) ? focusPluginWindow(plugin, section as string) : false
  )
  handle('lanes:pluginWindowsOpen', () => pluginWindowsOpen())
  handle('lanes:pluginWindowLook', async () => lookOf(await loadState()))
  /*
   * What a section's window asks of the app's window — only from a window
   * this app opened for a section, about that section: put it back in a pane;
   * close; words for a thread's composer; a ritual's thread in front; a new
   * thread, started with its words; a vault page, in a tab of its own. The
   * app's window comes forward for each but a close.
   */
  handle('lanes:pluginWindowAsk', async (e, op: unknown, arg: unknown) => {
    const at = sectionOfWindow(e.sender)
    if (!at) return false
    const main = win && !win.isDestroyed() ? win : null
    const front = (): void => {
      if (!main) return
      if (main.isMinimized()) main.restore()
      main.show()
      main.focus()
    }
    const id = `${at.plugin}/${at.section}`
    if (op === 'close') return closePluginWindow(at.plugin, at.section)
    if (!main) return false
    if (op === 'back') {
      main.webContents.send('lanes:pluginOpenHere', id)
      front()
      closePluginWindow(at.plugin, at.section)
      return true
    }
    if (op === 'message' && typeof arg === 'string' && arg.trim()) {
      main.webContents.send('lanes:pluginDraft', { id, text: arg.slice(0, 20_000) })
      front()
      return true
    }
    if (op === 'start' && typeof arg === 'string' && arg.length <= 40_000) {
      let d: unknown = null
      try {
        d = JSON.parse(arg)
      } catch {
        return false
      }
      const o = (typeof d === 'object' && d !== null ? d : {}) as { text?: unknown; title?: unknown }
      const text = typeof o.text === 'string' ? o.text.slice(0, 20_000) : ''
      const title = typeof o.title === 'string' ? o.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
      if (!text.trim()) return false
      main.webContents.send('lanes:pluginStart', { id, text, title })
      front()
      return true
    }
    if (op === 'page' && typeof arg === 'string') {
      const a = await artifactInfo(arg)
      if (!a) return false
      main.webContents.send('lanes:openArtifact', a.path)
      front()
      return true
    }
    if (op === 'thread' && typeof arg === 'string' && isSessionId(arg)) {
      main.webContents.send('lanes:pluginThread', arg)
      front()
      return true
    }
    return false
  })
  // The checks' door to a section's window: what it shows, a press in it, a size. Development captures only.
  if (devEnv('LANES_CAPTURE')) {
    handle('lanes:devPluginWindow', (_e, op: unknown, plugin: unknown, section: unknown, a: unknown, b: unknown) => {
      if (!twoNames(plugin, section)) return null
      if (op === 'probe') return probePluginWindow(plugin, section as string)
      if (op === 'press' && typeof a === 'number' && typeof b === 'number') return pressInPluginWindow(plugin, section as string, a, b)
      if (op === 'size' && typeof a === 'number' && typeof b === 'number') return sizePluginWindow(plugin, section as string, a, b)
      // Words handed over from the window's own page, as its screen's ui/message hands them.
      if (op === 'say' && typeof a === 'string') return sayFromPluginWindow(plugin, section as string, a)
      // A picture of it, beside the check's own shot (LANES_CAPTURE names where that goes).
      if (op === 'shot' && typeof a === 'string' && /^[a-z0-9-]{1,40}$/.test(a)) {
        const shot = devEnv('LANES_CAPTURE') ?? ''
        return shootPluginWindow(plugin, section as string, shot.replace(/\.png$/, '') + `-${a}.png`)
      }
      return null
    })
  }
  handle('lanes:pluginRitualRun', (_e, id: unknown, ritual: unknown) =>
    typeof id === 'string' && typeof ritual === 'string' ? pluginRitualRun(id, ritual) : { ok: false, why: 'invalid' }
  )
  handle('lanes:pluginRitualSchedule', (_e, id: unknown, ritual: unknown, on: unknown) =>
    typeof id === 'string' && typeof ritual === 'string' && typeof on === 'boolean' ? pluginRitualSchedule(id, ritual, on) : false
  )
  handle('lanes:pluginCall', (_e, plugin: unknown, method: unknown, params: unknown) =>
    typeof plugin === 'string' && typeof method === 'string' ? pluginCall(plugin, method, params) : { error: { code: -32600, message: 'invalid' } }
  )
  handle('lanes:artifactMtime', (_e, path: string) => artifactMtime(path))
  handle('lanes:artifactsList', () => listArtifacts())
  // Where the pointer is in the window's page — CSS px from the top left of
  // its content — or null when it is not over the window: what a swipe an
  // artifact's page passed on is believed by. A wheel is turned where the
  // pointer is, and the window cannot see the pointer over a page, a frame of
  // its own (App.tsx, the trackpad).
  // The edge menu's shortcuts, each with its key: the Shortcuts menu made
  // again from them, and the ones whose globe is on registered with the Mac.
  // Answers which of those the Mac refused (edgeKeys.ts).
  handle('lanes:edgeKeys', (_e, list: unknown) => setEdgeKeys(edgeKeysIn(list)))
  // A key being recorded, or no longer: the keys held anywhere let go meanwhile.
  handle('lanes:edgeRecording', (_e, on: unknown) => setEdgeRecording(on === true))
  /*
   * THE QUICK PROMPT (quickPrompt.ts). The app's window says which thread is
   * open in it and takes the words sent; only the panel's own page sends
   * them, puts itself away and says how tall it is.
   */
  const fromApp = (e: Electron.IpcMainInvokeEvent): boolean => Boolean(win && !win.isDestroyed() && e.sender === win.webContents)
  handle('lanes:quickTarget', (e, id: unknown, title: unknown) => {
    if (!fromApp(e)) return false
    setQuickTarget(quickTargetIn(id, title))
    return true
  })
  handle('lanes:quickTake', (e) => (fromApp(e) ? takeQuickPrompt() : null))
  handle('lanes:quickSend', (e, text: unknown, where: unknown) => (isQuickPanel(e.sender) ? sendQuickPrompt(text, where) : false))
  handle('lanes:quickHide', (e) => {
    if (!isQuickPanel(e.sender)) return false
    hideQuickPrompt()
    return true
  })
  handle('lanes:quickSize', (e, h: unknown) => {
    if (!isQuickPanel(e.sender)) return false
    sizeQuickPrompt(h)
    return true
  })
  // The checks' door to the panel: brought up, looked at, typed in, pictured. Development captures only.
  if (devEnv('LANES_CAPTURE')) {
    handle('lanes:devQuick', async (_e, op: unknown, arg: unknown) => {
      if (op === 'open') {
        await toggleQuickPrompt()
        return probeQuickPrompt()
      }
      if (op === 'probe') return probeQuickPrompt()
      if (op === 'type' && typeof arg === 'string' && arg.length <= 2000) return typeInQuickPrompt(arg)
      if (op === 'shot' && typeof arg === 'string' && /^[a-z0-9-]{1,40}$/.test(arg)) {
        const shot = devEnv('LANES_CAPTURE') ?? ''
        return shootQuickPrompt(shot.replace(/\.png$/, '') + `-${arg}.png`)
      }
      return null
    })
  }
  handle('lanes:pointer', (e) => {
    const from = BrowserWindow.fromWebContents(e.sender)
    if (!from) return null
    if (checkPointer) return checkPointer
    const p = screen.getCursorScreenPoint()
    const b = from.getContentBounds()
    const z = e.sender.getZoomFactor() || 1
    const x = (p.x - b.x) / z
    const y = (p.y - b.y) / z
    return x < 0 || y < 0 || x > b.width / z || y > b.height / z ? null : { x, y }
  })
  handle('lanes:artifactSource', (_e, path: string) => openArtifactSource(path))
  // Whether the frame shows that artifact's own page, read off the frame's
  // address, which only main can: a link inside a page can take its frame to
  // another one while the tab still names the first.
  handle('lanes:artifactShown', (e, path: string) => artifactShown(path, framesOf(e)))
  // Its comments, kept by main in `.lanes/comments/` — the window names the
  // artifact, never the file (artifacts.ts).
  handle('lanes:artifactComments', (_e, path: string) => artifactComments(path))
  handle('lanes:artifactComment', (_e, path: string, op: unknown) => changeArtifactComments(path, op))
  handle('lanes:artifactReattach', (_e, from: string, to: string) => reattachArtifactComments(from, to))
  // What a page asks done, written down in `.lanes/actions/` for whatever
  // reads it, and never done: only for the page the frame shows, by the path
  // main derives (artifacts.ts).
  handle('lanes:artifactAct', (e, path: string, intent: unknown) => actOnArtifact(path, intent, framesOf(e)))
  // And how they stand, on the window's tick — the reader's status file read,
  // never written — for the page the frame shows; and the log, as text.
  handle('lanes:artifactActs', (e, path: string, stamp: unknown) => artifactActs(path, stamp, framesOf(e)))
  handle('lanes:artifactActsSource', (_e, path: string) => openArtifactActs(path))
  // What a page keeps, in `.lanes/artifact-state/`: read and kept only for the
  // page the frame shows; how much, and a person's reset, the window's own.
  handle('lanes:artifactState', (e, path: string) => getPageState(path, framesOf(e)))
  handle('lanes:artifactStateSet', (e, path: string, value: unknown) => setPageState(path, value, framesOf(e)))
  handle('lanes:artifactStateInfo', (_e, path: string) => pageStateInfo(path))
  handle('lanes:artifactStateReset', (_e, path: string) => resetPageState(path))
  // The Pages bar's snapshots: the part of the window a starred page is drawn
  // in, taken by main for a page a frame shows, and kept in Lanes' own folder
  // (pageShots.ts); and those kept, read back for the bar.
  handle('lanes:pageShot', (e, path: string, rect: unknown) => takePageShot(e.sender, path, rect, framesOf(e)))
  handle('lanes:pageShots', (_e, paths: unknown) => pageShots(paths))

  handle('lanes:searchTasks', (_e, q: string) => searchTasks(q))
  // A note's comments and an artifact's, in one list: each kind ranked by the
  // same rule, the notes' first where the query ties.
  handle('lanes:searchComments', async (_e, q: string) => {
    const [notes, pages] = await Promise.all([searchComments(q), searchArtifactComments(q)])
    return [...notes, ...pages].slice(0, 80)
  })
  handle('lanes:openTasks', () => openTaskCount())
  handle('lanes:searchContent', (_e, query: string) => searchContent(query))
  // Cheap, tokenless, and asked at launch: a signed-out CLI should be known
  // before a message is composed, not after one has been lost to it.
  handle('lanes:authStatus', () => authStatus())
  // What a first setup left for the window to open on (setup.ts): asked once.
  handle('lanes:setup:welcome', () => takeWelcome())
  // Settings' Set up…: the window has asked already if a turn is running.
  handle('lanes:setUpAgain', () => setUpAgain(true))
  // Threads by what was SAID in them, not by the name the CLI cut off the
  // opening prompt. The family's own pathways collapse a phrase that predates
  // a fork into the one thread that shows it.
  handle('lanes:searchThreads', async (_e, query: string) =>
    searchThreads(query, (await loadState()).pathways)
  )

  handle('lanes:threads', async () => threads((await loadState()).pathways))
  /*
   * The threads another process holds — a session the Claude app is running
   * for the phone, most often. The window asks when it opens one and, while
   * one on screen is held, every few seconds, so the hold lifts soon after the
   * other side lets go. `fresh` asks the CLI again rather than taking the last
   * answer; either way an ask is shared with any other in flight.
   */
  handle('lanes:elsewhere', async (_e, fresh?: boolean) => (await lookElsewhere(fresh ? 0 : undefined)).list)
  /** How far a thread's transcript has got: the window re-reads one it is following when this moves. */
  handle('lanes:threadStamp', (_e, id: string) => (isSessionId(id) ? transcriptStamp(id) : null))
  handle('lanes:thread', async (_e, id: string) => {
    if (!isSessionId(id)) return null
    const st = await loadState()
    return loadThread(id, st.pathways, st.pathwayLabels, st.contextWindows)
  })
  /**
   * The fork, and the one record that makes it a path of something rather than
   * a thread of its own.
   *
   * Written here rather than in the renderer because this is the only side that
   * knows where the cut actually fell — and because the copy has to exist before
   * anything claims kinship with it. That order is the whole failure story: a
   * crash between the two leaves a perfectly good standalone thread, which is
   * what forks were before any of this, while the reverse would leave a record
   * pointing at a file that was never written.
   */
  handle(
    'lanes:fork',
    async (
      _e,
      id: string,
      atMessage: number,
      keep: boolean,
      expect?: ForkExpect
    ): Promise<ForkResult> => {
      if (!isSessionId(id)) return { ok: false, reason: 'unreadable' }
      const res = await forkThread(id, atMessage, keep, expect)
      if (!res.ok) return res

      const prev = await loadState()
      const parent = canonicalParent(prev.pathways, id, res.at.sharedLines)
      const root = familyRoot(prev.pathways, parent)
      const patch: Partial<AppState> = {
        pathways: {
          ...prev.pathways,
          [res.at.id]: {
            parent,
            sharedLines: res.at.sharedLines,
            forkUuid: res.at.forkUuid,
            created: Date.now()
          }
        },
        pathwayActive: { ...prev.pathwayActive, [root]: res.at.id }
      }
      // What a pathway inherits from the session it was cut out of. Each of
      // these is keyed by session id and each is as true of the copy as of the
      // original — but they are copied ONCE, not kept in step: from here on each
      // path is its own CLI session and may be answered by a different model.
      const settings = prev.threadSettings[id]
      if (settings) patch.threadSettings = { ...prev.threadSettings, [res.at.id]: settings }
      const note = prev.attachments[id]
      if (note) patch.attachments = { ...prev.attachments, [res.at.id]: note }
      const lane = prev.laneOverrides[id]
      if (lane) patch.laneOverrides = { ...prev.laneOverrides, [res.at.id]: lane }

      const state = await patchState(patch)
      // patchState debounces its write by 250ms. A crash inside that window
      // would leave the copy on disk with nothing recording what it is a path
      // of — recoverable, since it degrades to a standalone thread, but there is
      // no reason to carry the window when closing it costs one write.
      await flushNow()
      return { ok: true, at: res.at, state }
    }
  )

  /**
   * Letting one path go. To the system Trash, not to nothing — a path is a
   * conversation, and the app's answer to deleting one is the same as its
   * answer to deleting a note: recoverable in the Finder, so this can be a menu
   * item rather than a modal.
   *
   * Only a PATH can be let go this way. A family's root is the thread itself,
   * and throwing away a whole conversation is a different question from
   * dropping one of the ways it went.
   *
   * Its own children are promoted, not swept up with it. Every pathway is a
   * complete transcript, so a child that loses its parent has lost a grouping
   * and not a word — it simply becomes a thread of its own.
   */
  handle(
    'lanes:pathTrash',
    async (_e, id: string): Promise<{ ok: boolean; state?: AppState }> => {
      if (!isSessionId(id)) return { ok: false }
      const prev = await loadState()
      if (!prev.pathways[id]) return { ok: false }
      try {
        await shell.trashItem(join(sessionsDir(), `${id}.jsonl`))
      } catch {
        return { ok: false }
      }
      const pathways: Pathways = {}
      for (const [child, rec] of Object.entries(prev.pathways)) {
        if (child === id || rec.parent === id) continue
        pathways[child] = rec
      }
      const pathwayActive: Record<string, string> = {}
      for (const [root, at] of Object.entries(prev.pathwayActive)) {
        if (at !== id && familyRoot(pathways, at) === root) pathwayActive[root] = at
      }
      const { [id]: _gone, ...pathwayLabels } = prev.pathwayLabels
      const state = await patchState({ pathways, pathwayActive, pathwayLabels })
      await flushNow()
      scheduleRefresh(300)
      return { ok: true, state }
    }
  )

  handle(
    'lanes:send',
    async (
      _e,
      opts: StartOptions,
      text: string,
      quote?: Quote,
      images?: Attachment[]
    ) => {
      /*
       * NOT INTO A THREAD SOMETHING ELSE IS RUNNING. A send that would start
       * a process — the thread has none of Lanes' own yet — on a session
       * another process holds is refused, and says so: the Claude app keeps a
       * phone session up between turns, and a second writer on the same
       * transcript would part the thread in two. Asked afresh, since the
       * window's picture can be a sweep old. The window keeps the words and
       * offers a copy to write in instead (ElsewhereNote).
       */
      const id = opts.sessionId
      if (id && isSessionId(id) && !opts.fresh && !sessions.get(id)?.pid) {
        const { list } = await lookElsewhere(0)
        if (list.some((x) => x.id === id)) {
          win?.webContents.send('lanes:elsewhere', list)
          return null
        }
      }
      const s = sessionFor(opts, ...(await defaultsFor(opts)))
      s.send(text, quote, images)
      return s.sessionId
    }
  )

  /*
   * CONTINUE ON PHONE. A thread's own process opened to the phone through
   * Remote Control, or let go of it (CliSession.phoneOn/phoneOff). Not a
   * thread another process holds: that one is on the phone already, through
   * whoever holds it, and a process of Lanes' own beside it would split it.
   */
  handle('lanes:phone', async (_e, opts: StartOptions, on: boolean) => {
    const id = opts?.sessionId
    if (!isSessionId(id)) return null
    if (on !== true) {
      await sessions.get(id)?.phoneOff()
      return null
    }
    if (!opts.fresh && !sessions.get(id)?.pid) {
      const { list } = await lookElsewhere(0)
      if (list.some((x) => x.id === id)) {
        win?.webContents.send('lanes:elsewhere', list)
        return null
      }
    }
    return sessionFor(opts, ...(await defaultsFor(opts))).phoneOn()
  })

  /** Every thread on the phone now, for a window that was loaded since. */
  handle('lanes:phones', () =>
    [...sessions.values()].map((s) => s.phone).filter((p): p is NonNullable<typeof p> => p !== null)
  )

  handle('lanes:configure', async (_e, opts: StartOptions) => {
    sessionFor(opts, ...(await defaultsFor(opts)))
    return true
  })

  handle('lanes:interrupt', (_e, sessionId: string) => {
    sessions.get(sessionId)?.interrupt()
    return true
  })

  /**
   * A closed tab's chat has nothing left to talk to. Reading a chat never
   * spawned anything — `spawn()` runs from `send()` alone — so this only bites
   * for a chat that was actually used, and the next open resumes it from the
   * transcript the same way a relaunch does.
   */
  handle('lanes:close', (_e, sessionId: string) => {
    const s = sessions.get(sessionId)
    if (!s) return false
    // A thread on the phone keeps its process with no tab on it: the phone
    // is talking to it. Stop, on its card, is what lets it go.
    if (s.onPhone) return false
    s.kill()
    sessions.delete(sessionId)
    return true
  })

  /*
   * A yes or a no to a Guarded refusal. Only which session, and which
   * question, are read off what the page sends back: the session checks the
   * id against the refusal it emitted, and how wide a yes is comes from its
   * own record of that refusal, never from the request returned with it.
   */
  handle('lanes:answer', (_e, request: unknown, approved: unknown, always: unknown) => {
    const said = (request ?? {}) as { sessionId?: unknown; id?: unknown }
    if (!isSessionId(said.sessionId)) return false
    // Always is a wish, not a rule: which rule is main's own record's (cli.ts `answer`).
    void sessions.get(said.sessionId)?.answer({ id: said.id }, approved === true, approved === true && always === true)
    return true
  })

  /*
   * SETTINGS → IPHONE (link.ts). Whether the link runs, where it listens, the
   * pairing link it draws as a QR code; a new key; the key forgotten. The
   * switch is kept in the state too, so the link starts again at launch.
   */
  handle('lanes:linkStatus', () => linkStatus())
  handle('lanes:linkSwitch', async (_e, on: unknown) => {
    const st = await loadState()
    await patchState({ phoneLink: { ...st.phoneLink, on: on === true } })
    return switchLink(on === true)
  })
  handle('lanes:linkPairAgain', () => pairAgain())
  // Settings → iPhone → Recordings: what writes them up, where they go, the newest few.
  handle('lanes:recordings', () => recordingsOverview())
  handle('lanes:recordingsCheck', () => recheckRecordings())
  // The threads the phone started that are not opened here yet, and the card letting them go.
  handle('lanes:fromPhone', () => phoneStarted())
  handle('lanes:fromPhoneDone', (_e, ids: unknown) =>
    doneOnMac(Array.isArray(ids) ? ids.filter(isSessionId) : [])
  )
  handle('lanes:linkForget', async () => {
    const st = await loadState()
    await patchState({ phoneLink: { ...st.phoneLink, on: false } })
    return forgetPhone()
  })

  // Worth printing before anything else: in a packaged app this is the single
  // most likely thing to be wrong, and it is invisible from the UI.
  if (devEnv('LANES_DEBUG_CLI')) {
    const c = resolveClaude()
    console.log(`claude: ${c.bin} (via ${c.via})`)
    console.log(`PATH:   ${c.path}`)
  }

  // Runs a quit left running are said to have stopped before anything reads them.
  await settleRuns()
  // The edge menu's keys make the menu again as they change, and open in this window.
  wireEdgeKeys({ rebuild: buildMenu, window: () => win, prompt: () => void toggleQuickPrompt() })
  // The quick prompt's panel: the app's own page in it; its words go to this window, made again if it was closed.
  wireQuickPrompt({
    load: (w, search) => (RENDERER_URL ? w.loadURL(`${RENDERER_URL}?${search}`) : w.loadFile(INDEX, { search })),
    mainWindow: () => {
      if (!win || win.isDestroyed()) createWindow()
      return win as BrowserWindow
    },
    checking: Boolean(devEnv('LANES_CAPTURE'))
  })
  buildMenu()
  backWatch = watchFromPhone({
    tell: (l) => tell('lanes:fromPhone', l),
    back: (why) => tell('lanes:back', why)
  })
  createWindow()
  startSweeping()
  // Made ahead, hidden, a moment after the window: the first press of its key shows it at once.
  setTimeout(() => warmQuickPrompt(), 2500)
  // The sections that were in windows of their own when Lanes quit, back where they stood.
  void loadState().then((st) => {
    lookDark = darkOf(st.theme)
    return windowsOpenAtQuit()
  }).then((list) => {
    for (const w of list) void openPluginWindow(w.plugin, w.section)
  })
  void startLink({
    state: loadState,
    threads: async () => threads((await loadState()).pathways),
    thread: async (id) => {
      const st = await loadState()
      return loadThread(id, st.pathways, st.pathwayLabels, st.contextWindows)
    },
    session: (id) => sessions.get(id),
    sessionFor: (opts) => sessionFor(opts),
    heldElsewhere: async (id) => (await lookElsewhere(0)).list.some((x) => x.id === id),
    started: (id, text) => startedOnPhone(id, text),
    file: async (id, lane) => {
      const st = await loadState()
      await patchState({ laneOverrides: { ...st.laneOverrides, [id]: lane } })
      // The window holds the state it patches from: told, or its next patch would drop this.
      tell('lanes:filed', { sessionId: id, lane })
    },
    name: (id) => nameFromPhone(id),
    listNotes,
    readNote,
    createNote: async (name, into) => {
      const res = await createNote(name, into)
      if (res.ok) dropWeights()
      return res
    },
    writeNote: async (path, body, base) => {
      const res = await writeNote(path, body, base)
      // A write by main's own hand re-signs the index, so the sweep finds nothing
      // new: the window is told, or a note made on the phone stays out of the rail
      // until something else moves.
      if (res.ok) void listNotes().then((n) => tell('lanes:notes', n))
      return res
    },
    saveAttachment: (folder, name, bytes) => saveAttachment(folder, name, bytes),
    say,
    setMarks: async (marks) => {
      await patchState({ marks })
      // The window patches the stars whole from its own copy: told, or its next star would undo this one.
      tell('lanes:marks', marks)
    },
    changed: (status) => tell('lanes:link', status)
  })
  /*
   * RECORDINGS FROM THE PHONE (recordings.ts): written up by whisper.cpp here,
   * filed into the vault, a thread started on each. Started whether or not the
   * link is on, so what came before Lanes last quit is finished now.
   */
  const userData = app.getPath('userData')
  void startRecordings({
    dir: join(userData, 'phone-recordings'),
    pieces: join(userData, 'phone-meetings'),
    whisperDir: join(userData, 'whisper'),
    settings: async () => {
      const p = (await loadState()).phoneLink
      return {
        notesInto: p?.notesInto ?? '',
        meetingsInto: p?.meetingsInto ?? '',
        threads: p?.recordingThreads !== false,
        afterMeeting: p?.afterMeeting ?? '',
        afterVoice: p?.afterVoice ?? ''
      }
    },
    inbox: inboxOf,
    hasFolder: async (rel) => {
      const r = vaultPath(rel)
      if (r === null) return false
      try {
        return (await stat(join(VAULT, r))).isDirectory()
      } catch {
        return false
      }
    },
    readVault: async (rel) => {
      const r = vaultPath(rel)
      if (r === null) return null
      try {
        return await readFile(join(VAULT, r), 'utf8')
      } catch {
        return null
      }
    },
    addFile: async (folder, name, body) => {
      const res = await addVaultFile(folder, name, body)
      // Main's own write re-signs the index: the window is told, or the file stays out of the rail.
      if (res.ok) {
        dropWeights()
        void listNotes().then((n) => tell('lanes:notes', n))
      }
      return res
    },
    skills: async () => (await listSkills()).map((s) => s.id),
    startThread: (text) => startRecordingThread(text),
    changed: () => {
      tell('lanes:recordings', null)
    },
    overrides: {
      cli: devEnv('LANES_WHISPER_CLI'),
      model: devEnv('LANES_WHISPER_MODEL'),
      vad: devEnv('LANES_WHISPER_VAD'),
      convert: devEnv('LANES_AFCONVERT'),
      nice: devEnv('LANES_NICE') === 'none' ? null : undefined
    }
  })
  startUpdates({
    tell,
    // A reply anywhere is said first: it lands on its own, while a question
    // waits for you — and is said once the replies are in.
    holding: () => {
      const held = [...sessions.values()].map((s) => s.holding)
      return held.includes('reply') ? 'reply' : held.includes('question') ? 'question' : null
    },
    // "Installing the update", in the theme the window wears.
    showInstalling: async (reopen) => {
      const theme = (await loadState()).theme
      return showInstalling(reopen, theme === 'dark' || (theme === 'auto' && nativeTheme.shouldUseDarkColors))
    }
  })
  scheduler = startScheduler({
    sessionFor,
    close: (id) => {
      if (sessions.get(id)?.onPhone) return
      sessions.get(id)?.kill()
      sessions.delete(id)
    },
    tell,
    hasWindow: () => Boolean(win && !win.isDestroyed()),
    // A plugin's rituals: run as its saved prompts, each on its own switch.
    extra: ritualPrompts,
    onRun: ritualRunChanged
  })
  setRitualRunner((prompt) => scheduler?.runNow(prompt) ?? Promise.resolve(false))

  app.on('activate', () => {
    // Going in: the panel says so, and no window opens on the app that is leaving.
    const installing = installingPanel()
    if (installing) return installing.show()
    // The quick prompt's hidden panel is no window of the app's: with only it left, the window is made again.
    if (BrowserWindow.getAllWindows().filter((w) => !isQuickPanel(w.webContents)).length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  // Deliberately does NOT kill the sessions. Closing the window used to end
  // every turn in flight; on macOS the app is still running, the CLI keeps
  // going and keeps writing its transcript, and reopening reads the finished
  // answer back off disk. Elsewhere `app.quit()` reaches `before-quit`, which
  // is where the killing belongs.
  if (process.platform !== 'darwin') app.quit()
})

/**
 * Quitting is held open for one write. `patchState` debounces by 250ms, so a
 * synchronous quit tears the process down with the state file still on the
 * threadpool — losing whichever tab move or attachment happened in that window,
 * and an attachment is the only record of which note an unsent chat belongs to.
 *
 * The flag is what makes the second pass through here — the one `app.quit()`
 * below triggers — fall past the preventDefault rather than looping.
 */
let quitting = false

app.on('before-quit', (e) => {
  // A second ⌘Q while the update is being prepared would leave it half
  // started: the first one finishes it, and goes.
  if (quitting) {
    if (installBusy()) e.preventDefault()
    return
  }
  quitting = true
  // An update ready goes in once this process is gone (update.ts): said in a
  // panel while it is prepared, and the quit waits for that.
  const installing = installOnQuit()
  stopLink()
  // A section's window closed by the quit opens again at the next start.
  pluginWindowsQuitting()
  stopAllPlugins()
  // The edge menu's keys held anywhere on the Mac, given back, and the quick prompt's panel closed.
  releaseEdgeKeys()
  closeQuickPrompt()
  for (const s of sessions.values()) s.kill()
  if (refreshTimer) clearTimeout(refreshTimer)
  if (sweepTimer) clearInterval(sweepTimer)
  e.preventDefault()
  // The notes' writes too, not only the state file: a save handed to main a
  // moment before quitting is still in the queue, and tearing the process
  // down under it is the last few words of a note going nowhere. And what an
  // artifact's page kept in its last second, still waiting to be written.
  void Promise.allSettled([flushNow(), drainWrites(), flushPageStates(), installing]).finally(() => app.quit())
})
