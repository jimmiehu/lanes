import { app, BrowserWindow, dialog, Menu, nativeTheme, session, shell, type MenuItemConstructorOptions } from 'electron'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CliSession, knownFlags } from './cli'
import { authStatus, resolveClaude } from './which'
import { canonicalParent, familyRoot } from '../shared/pathways'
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
  mediaPath,
  saveAttachment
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
import { fenceAllows, isArtifactPath, isArtifactUrl, typeOf, vaultPathOfUrl } from '../shared/artifacts'
import { MEDIA_MAX } from '../shared/link'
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
import { forgetPhone, linkEvent, linkStatus, linkThreadsMoved, pairAgain, startLink, stopLink, switchLink } from './link'
import { placeGuides } from './guides'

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
let scheduler: { poke: () => void } | null = null
/** Set once there is a folder to work in. Until then there is no window to make. */
let launched = false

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
              accelerator: 'Alt+CmdOrCtrl+R',
              click: () => win?.webContents.send('lanes:readAloud', 'toggle')
            },
            {
              label: t('Stop Reading Aloud'),
              accelerator: 'Alt+CmdOrCtrl+.',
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
          accelerator: 'CmdOrCtrl+R',
          click: () => win?.webContents.send('lanes:reloadPage')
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
    {
      label: t('Window'),
      submenu: [
        {
          label: t('Close Tab'),
          accelerator: 'CmdOrCtrl+W',
          click: () => win?.webContents.send('lanes:closeTab')
        },
        { role: 'close', label: t('Close Window'), accelerator: 'Shift+CmdOrCtrl+W' },
        { role: 'minimize', label: t('Minimize') },
        { type: 'separator' },
        { role: 'front', label: t('Bring All to Front') }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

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
         * is (`alt+3`, ⌥3; `alt+6`, ⌥6; `meta+k`, ⌘K; `meta+shift+t`, ⇧⌘T; `meta+alt+1`, ⌥⌘1; `ctrl+tab`, ⌃⇥; `menu+w`, the menu's
         * ⌘W; `menu+read` and `menu+stop`, its ⌥⌘R and ⌥⌘.), or `lanes-check:wheel <x> <y>`, the wheel turned there. Only from
         * the window's own page, and only here.
         */
        win?.webContents.on('console-message', (details) => {
          if (details.frame?.parent || !win) return
          const dbg = win.webContents.debugger
          const m = /^lanes-check:(press|wheel) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)$/.exec(details.message)
          const k = /^lanes-check:key ([a-z]|alt\+[1-6]|meta\+[a-z1-9]|meta\+shift\+[a-z]|meta\+alt\+[1-9]|ctrl\+tab|menu\+(?:[wr]|read|stop))$/.exec(details.message)
          if (!m && !k) return
          void (async () => {
            const chord = /^(alt|meta|meta\+shift|meta\+alt)\+([a-z1-9])$/.exec(k?.[1] ?? '')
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
              const digit = /^[1-9]$/.test(ch)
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

  // Closed is gone. Every `win?.` after this is a no-op rather than a call into
  // a destroyed window — which is what a scheduled run, or a turn left running
  // when the window closed, would otherwise make on every event.
  win.on('closed', () => {
    win = null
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
  setReadOnlyFolders(foldersIn(st.readOnlyFolders))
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
    setReadOnlyFolders(foldersIn(st.readOnlyFolders))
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
  // A picture or a sound a note embeds (`![[photo.jpg]]`): its bytes, through the asset guard.
  handle('lanes:noteMedia', async (_e, target: unknown, from: unknown) => {
    if (typeof target !== 'string') return null
    const rel = mediaPath(target, typeof from === 'string' ? from : null)
    const type = rel === null ? null : typeOf(rel)
    if (rel === null || type === null) return null
    try {
      const full = join(VAULT, rel)
      if ((await stat(full)).size > MEDIA_MAX) return null
      return { type, base64: (await readFile(full)).toString('base64') }
    } catch {
      return null
    }
  })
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
    if ('readOnlyFolders' in clean) setReadOnlyFolders(foldersIn(next.readOnlyFolders))
    // Another language: the menu is built again in it, and every dialog after.
    if ('language' in clean) {
      setLang(langOf(next.language, systemLang()))
      buildMenu()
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
  handle('lanes:artifactMtime', (_e, path: string) => artifactMtime(path))
  handle('lanes:artifactsList', () => listArtifacts())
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
  handle('lanes:answer', (_e, request: unknown, approved: unknown) => {
    const said = (request ?? {}) as { sessionId?: unknown; id?: unknown }
    if (!isSessionId(said.sessionId)) return false
    void sessions.get(said.sessionId)?.answer({ id: said.id }, approved === true)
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
  buildMenu()
  createWindow()
  startSweeping()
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
    file: async (id, lane) => {
      const st = await loadState()
      await patchState({ laneOverrides: { ...st.laneOverrides, [id]: lane } })
      // The window holds the state it patches from: told, or its next patch would drop this.
      tell('lanes:filed', { sessionId: id, lane })
    },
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
    hasWindow: () => Boolean(win && !win.isDestroyed())
  })

  app.on('activate', () => {
    // Going in: the panel says so, and no window opens on the app that is leaving.
    const installing = installingPanel()
    if (installing) return installing.show()
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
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
